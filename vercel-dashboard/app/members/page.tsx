'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { Empty, PageHeading, Tip } from '../../components/UI';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  UNATTRIBUTED, approvedTarget, contribution, formatDuration,
  type CreditBasis, type MemberTarget, type ProjectInfo,
} from '../../lib/workspace';

function TargetEditor({ memberId, memberName, projectKey, target }: {
  memberId: string; memberName: string; projectKey: string; target?: MemberTarget;
}) {
  const { commit, saving, ready } = useWorkspace();
  const [value, setValue] = useState(target?.seconds == null ? '' : String(target.seconds / 3600));
  const [confirmed, setConfirmed] = useState(target?.confirmed ?? false);
  const [error, setError] = useState('');

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = value.trim() === '' ? null : Number(value);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 1000000)) {
      setError('Enter a number from 0 to 1,000,000 hours.');
      return;
    }
    setError('');
    void commit(current => {
      const targets = current.targets.filter(t =>
        t.projectKey !== projectKey || t.memberId !== memberId || t.basis !== 'approved');
      targets.push({
        memberId, projectKey, basis: 'approved', seconds: amount === null ? null : amount * 3600,
        confirmed: amount !== null && confirmed,
      });
      return { ...current, targets };
    }, 'Target saved.');
  }

  return (
    <form className="target-editor" onSubmit={save}>
      <label className="target-input">
        Target hours
        <input aria-label={`Target hours for ${memberName}`} type="number" min="0" max="1000000"
          step="any" placeholder={target ? 'Unset' : '10 (default)'} value={value}
          onChange={event => { setValue(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="target-confirmation"><input type="checkbox" checked={confirmed} disabled={!value.trim()}
        onChange={event => setConfirmed(event.target.checked)} /> Target confirmed</label>
      <button className="button small" disabled={!ready || saving}>Save target</button>
      {error && <span role="alert" className="field-error">{error}</span>}
    </form>
  );
}

function ProjectMembers({ project }: { project: ProjectInfo }) {
  const { data, commit, saving, ready, canWrite } = useWorkspace();
  const [role, setRole] = useState<CreditBasis>('annotator');
  const [name, setName] = useState('');
  const [actor, setActor] = useState('');
  const [member, setMember] = useState('');
  const [error, setError] = useState('');
  const records = data.recordings.filter(record => record.projectKey === project.key);
  const actors = [...new Set(records
    .map(record => role === 'collector' ? record.collector : record.annotator)
    .filter((value): value is string => Boolean(value?.trim())))].sort();
  const rows = contribution(data, project.key, role, 'approved');
  const mappings = data.mappings.filter(mapping => mapping.projectKey === project.key && mapping.role === role);
  const eligibleSeconds = rows.reduce((total, row) => total + row.seconds, 0);
  const canSave = ready && !saving && canWrite;

  function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = name.trim();
    if (!displayName) {
      setError('Enter a display name.');
      return;
    }
    if (data.members.some(item => item.name.toLowerCase() === displayName.toLowerCase())) {
      setError('A member with that name already exists.');
      return;
    }
    setError('');
    void commit(current => ({
      ...current,
      members: [...current.members, { id: crypto.randomUUID(), name: displayName }],
    }), 'Member added.').then(saved => { if (saved) setName(''); });
  }

  function saveMapping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!actors.includes(actor) || !data.members.some(item => item.id === member)) return;
    void commit(current => ({
      ...current,
      mappings: [
        ...current.mappings.filter(m => m.projectKey !== project.key || m.role !== role || m.actor !== actor),
        { projectKey: project.key, role, actor, memberId: member },
      ],
    }), 'Attribution mapping saved.');
  }

  function removeMapping(sourceId: string) {
    void commit(current => ({
      ...current,
      mappings: current.mappings.filter(m => m.projectKey !== project.key || m.role !== role || m.actor !== sourceId),
    }), 'Mapping removed.');
  }

  return (
    <>
      <div className="members-controls panel">
        <label>
          Group approved recordings by
          <select value={role} onChange={event => { setRole(event.target.value as CreditBasis); setActor(''); }}>
            <option value="annotator">Annotation author</option>
            <option value="collector">Collector</option>
          </select>
        </label>
        <div><p>The default annotation target is 10 hours. Only approved recordings with measured duration contribute hours.</p></div>
      </div>
      <Tip>Map source IDs to a team member to attribute approved audio. Missing approval, duration, or author evidence can limit the progress shown.</Tip>
      <section className="panel" aria-label="Approved contributions">
        <div className="section-title">
          <h2>{project.name}</h2>
          <span className="muted">{rows.reduce((total, row) => total + row.count, 0)} approved recordings</span>
        </div>
        <div className="member-list">
          {rows.map(row => {
            const unattributed = row.id === UNATTRIBUTED;
            const target = data.targets.find(t => t.memberId === row.id && t.projectKey === project.key && t.basis === 'approved');
            const { seconds: targetSeconds, confirmed } = approvedTarget(data, project.key, row.id);
            const showTarget = role === 'annotator' && !unattributed;
            const percentage = showTarget && confirmed && targetSeconds !== null && targetSeconds > 0 && row.count > row.unknown
              ? row.seconds / targetSeconds * 100 : null;
            return (
              <article className={`member-row ${unattributed ? 'unattributed' : ''}`} key={row.id}>
                <div className="member-info">
                  <span className="avatar" aria-hidden="true">{unattributed ? '?' : row.name.slice(0, 2).toUpperCase()}</span>
                  <div>
                    <h3>{row.name}</h3>
                    <span>{row.count} recordings · {row.unknown} unknown duration</span>
                    <Link className="text-link" href={`/recordings?member=${encodeURIComponent(row.id)}&role=${role}`}>
                      Inspect recordings <ArrowUpRight size={13} />
                    </Link>
                  </div>
                </div>
                <div className="member-hours">
                  <strong>{formatDuration(row.seconds)} <small>known</small></strong>
                  {showTarget && (
                    <>
                      <span>{targetSeconds === null ? 'Target unset' : `${formatDuration(targetSeconds)} target${confirmed ? '' : ' · unconfirmed'}`}</span>
                      {percentage === null ? (
                        <span>{targetSeconds === 0 ? 'Percentage unavailable for a zero target.'
                          : !confirmed || targetSeconds === null ? 'Set and confirm a positive target to show progress.'
                            : 'No measured approved audio mapped yet.'}</span>
                      ) : (
                        <>
                          <progress aria-label={`${row.name} target progress`} max={100} value={Math.min(100, percentage)} />
                          <span>{percentage.toFixed(1)}% · {formatDuration(Math.max(0, (targetSeconds ?? 0) - row.seconds))} remaining</span>
                        </>
                      )}
                    </>
                  )}
                </div>
                {showTarget && canWrite && <TargetEditor memberId={row.id} memberName={row.name} projectKey={project.key} target={target} />}
              </article>
            );
          })}
        </div>
        <p className="reconciliation">Total known approved audio across these groups <strong>{formatDuration(eligibleSeconds)}</strong></p>
      </section>
      {canWrite && <div className="two-column">
        <section className="panel">
          <div className="section-title"><h2>Add a member</h2></div>
          <form className="inline-form" onSubmit={addMember}>
            <label>Member display name<input required value={name} maxLength={80} onChange={event => setName(event.target.value)} /></label>
            <button className="button primary" disabled={!canSave}><Plus size={16} /> Add member</button>
          </form>
          {error && <p role="alert" className="field-error">{error}</p>}
        </section>
        <section className="panel" id="map-contributor">
          <div className="section-title"><h2>Map a source contributor</h2></div>
          <form className="mapping-form" onSubmit={saveMapping}>
            <label>
              {role === 'annotator' ? 'Annotation author' : 'Collector'} source ID
              <select required value={actor} onChange={event => setActor(event.target.value)}>
                <option value="">Choose a source ID</option>
                {actors.map(id => <option key={id}>{id}</option>)}
              </select>
            </label>
            <label>
              Team member
              <select aria-label="Team member" required value={member} onChange={event => setMember(event.target.value)}>
                <option value="">Choose a member</option>
                {data.members.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <button className="button primary" disabled={!canSave || !actor || !member}>Save mapping</button>
          </form>
          {actors.length === 0 && <p className="helper">This snapshot has no source IDs for the selected role.</p>}
          <ul className="mapping-list">
            {mappings.map(mapping => (
              <li key={mapping.actor}>
                <code>{mapping.actor}</code>
                <span>→ {data.members.find(item => item.id === mapping.memberId)?.name ?? 'Unknown member'}</span>
                <button disabled={!canSave} onClick={() => removeMapping(mapping.actor)}
                  aria-label={`Remove mapping for ${mapping.actor}`}>Remove</button>
              </li>
            ))}
          </ul>
        </section>
      </div>}
    </>
  );
}

export default function MembersPage() {
  const { data, loading } = useWorkspace();
  const project = data.projects.find(item => item.key === data.selectedProject);
  return (
    <>
      <PageHeading title="Member progress"
        description="Map source identities and track approved annotation hours." />
      {loading ? <p role="status">Loading member contributions…</p>
        : project ? <ProjectMembers key={project.key} project={project} /> : <Empty />}
    </>
  );
}
