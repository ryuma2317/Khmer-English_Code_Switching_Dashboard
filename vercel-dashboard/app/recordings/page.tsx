'use client';

import { Fragment, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { Badge, Empty, Hours, PageHeading } from '../../components/UI';
import { useWorkspace } from '../../context/WorkspaceContext';
import { filterRecordings, search, sortRecordings } from '../../lib/recordingList';
import { teamFollowUp } from '../../lib/teamProgress';
import { UNATTRIBUTED, contributorMappings, recordIssues, type Recording } from '../../lib/workspace';

const PAGE_SIZE = 25;
const states = ['draft', 'submitted', 'approved', 'rejected', 'unknown', 'completed', 'cancelled', 'unannotated'];

function RecordDetail({ record, onClose }: { record: Recording; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const fields = [
    ['Duration', <Fragment key="duration"><Hours seconds={record.seconds} />{record.seconds !== null && ` · ${record.seconds} s`}</Fragment>],
    ['Annotation state', <Badge key="state" value={record.state} />],
    ['Collector', record.collector ?? 'Unknown'],
    ['Annotation author', record.annotator ?? 'Unknown'],
    ['Assigned annotator', record.assignedAnnotator ?? 'Unavailable'],
    ['Source revision', record.updatedAt ? new Date(record.updatedAt).toLocaleString() : 'Unknown'],
    ['Speaker', record.speaker || 'Unavailable'],
    ['Topic', record.topic || 'Unavailable'],
  ] as const;
  const issues = recordIssues(record);
  return (
    <dialog ref={dialog} className="record-dialog" aria-label={`Recording ${record.taskId}`}
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="section-title">
        <h2>{record.taskId}</h2>
        <button type="button" className="icon-button" aria-label="Close recording details" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <dl className="detail-grid">
        {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <h3>Audio reference</h3>
      <p className="audio-reference">{record.audio || 'Unavailable'}</p>
      <h3>Transcript</h3>
      {record.transcript.trim() && !record.completed && (
        <p className="helper">Transcript text is saved. Completion evidence is missing or insufficient.</p>
      )}
      <p className="transcript">{record.transcript || 'No transcript is available.'}</p>
      {issues.length > 0 && <ul className="issue-list">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      <details><summary>Selected source</summary><pre>{JSON.stringify(record.raw, null, 2)}</pre></details>
      <details><summary>Annotation evidence ({record.annotations.length})</summary><pre>{JSON.stringify(record.annotations, null, 2)}</pre></details>
      <details><summary>Other source versions ({record.history.length})</summary><pre>{JSON.stringify(record.history, null, 2)}</pre></details>
    </dialog>
  );
}

function RecordingList() {
  const params = useSearchParams();
  const { data, loading } = useWorkspace();
  const [query, setQuery] = useState('');
  const [state, setState] = useState('all');
  const [issue, setIssue] = useState(params.get('issue') ?? 'all');
  const [actor, setActor] = useState('');
  const [sort, setSort] = useState('id');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [member, setMember] = useState(params.get('member') ?? '');
  const role = params.get('role') === 'collector' ? 'collector' : 'annotator';
  const followUp = role === 'annotator' && params.get('scope') === 'follow-up';
  useEffect(() => {
    setIssue(params.get('issue') ?? 'all');
    setMember(params.get('member') ?? '');
  }, [params]);
  useEffect(() => { setPage(1); }, [query, state, issue, actor, sort, data.selectedProject, member]);
  useEffect(() => { setActor(''); setSelected(null); }, [data.selectedProject]);

  const records = useMemo(
    () => data.recordings.filter(record => record.projectKey === data.selectedProject),
    [data.recordings, data.selectedProject],
  );
  const results = useMemo(() => {
    const input = search(records, query, true);
    const scoped = filterRecordings(input, {
      duration: issue === 'duration' ? 'missing' : undefined,
      missingContributor: issue === 'collector' || issue === 'annotator' ? issue : undefined,
      completion: issue === 'transcript' ? 'incomplete' : undefined,
      approval: member && !followUp ? 'approved' : undefined,
    });
    const mappings = contributorMappings(data, data.selectedProject, role);
    const matching = scoped.filter(record => {
      if (state !== 'all' && state !== record.state) return false;
      if (actor && actor !== record.collector && actor !== record.annotator) return false;
      if (issue === 'any' && recordIssues(record).length === 0) return false;
      if (!member) return true;
      const sourceId = role === 'collector' ? record.collector : record.annotator;
      const mapped = (sourceId === null ? undefined : mappings.get(sourceId)) ?? UNATTRIBUTED;
      if (member !== mapped) return false;
      if (!followUp) return true;
      const flags = teamFollowUp(record, mapped);
      return flags.awaitingReview || flags.missingEvidence;
    });
    if (sort === 'duration') return sortRecordings(matching, 'duration', 'desc');
    return sortRecordings(matching, sort === 'state' ? 'state' : 'id');
  }, [records, query, state, issue, actor, sort, member, role, followUp, data]);

  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = results.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const detail = records.find(record => record.key === selected);
  const actors = [...new Set(records.flatMap(record => [record.collector, record.annotator])
    .filter((value): value is string => Boolean(value?.trim())))].sort();
  const memberLabel = member === UNATTRIBUTED ? 'Unattributed' : data.members.find(item => item.id === member)?.name;
  function clear() {
    setQuery(''); setState('all'); setIssue('all'); setActor(''); setMember(''); setPage(1);
  }

  return (
    <>
      <PageHeading title="Recording list"
        description="Search Khmer–English transcripts and inspect the imported data." />
      {loading ? <p role="status">Loading recordings…</p> : !data.selectedProject ? <Empty /> : (
        <section className="panel recordings-panel">
          <div className="table-toolbar">
            <label className="search-box">
              <Search size={18} />
              <input aria-label="Search recordings" placeholder="Search ID, filename or transcript…"
                value={query} onChange={event => setQuery(event.target.value)} />
            </label>
            <select aria-label="Sort recordings" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="id">Recording ID</option>
              <option value="duration">Longest known duration</option>
              <option value="state">Approval and completion</option>
            </select>
          </div>
          <div className="filter-toolbar">
            <label>Annotation state<select value={state} onChange={event => setState(event.target.value)}>
              <option value="all">All states</option>
              {states.map(value => <option key={value}>{value}</option>)}
            </select></label>
            <label>Attention filter<select value={issue} onChange={event => setIssue(event.target.value)}>
              <option value="all">All records</option><option value="any">Any attention flag</option>
              <option value="duration">Missing duration</option><option value="collector">Missing collector</option>
              <option value="annotator">Missing annotation author</option><option value="transcript">Needs a completed transcript</option>
            </select></label>
            <label>Source contributor<select value={actor} onChange={event => setActor(event.target.value)}>
              <option value="">All contributors</option>
              {actors.map(value => <option key={value}>{value}</option>)}
            </select></label>
            <button type="button" className="text-link" onClick={clear}>Clear filters <X size={14} /></button>
          </div>
          {member && (
            <p className="active-filter">{followUp ? 'Follow-up recordings' : 'Approved recordings'} · {memberLabel ?? 'Unknown member'} · {role}
              <button type="button" onClick={() => setMember('')}>Remove member filter</button>
            </p>
          )}
          <div className="results-count" role="status">{results.length} matching recordings <span>of {records.length} imported</span></div>
          {visible.length ? (
            <div className="table-scroll">
              <table>
                <thead><tr><th scope="col">Recording ID</th><th scope="col">Duration</th><th scope="col">Collector</th>
                  <th scope="col">State</th><th scope="col">Attention</th><th scope="col">Details</th></tr></thead>
                <tbody>
                  {visible.map(record => {
                    const issueCount = recordIssues(record).length;
                    return (
                      <tr key={record.key}>
                        <td><strong className="task-id">{record.taskId}</strong></td>
                        <td><Hours seconds={record.seconds} /></td>
                        <td>{record.collector ?? 'Unknown'}</td>
                        <td><Badge value={record.state} /></td>
                        <td>{issueCount > 0 ? <span className="attention-count">{issueCount} flags</span> : 'Clear'}</td>
                        <td><button type="button" className="inspect-button" aria-label={`Inspect recording ${record.taskId}`}
                          onClick={() => setSelected(record.key)}>Inspect</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="no-results"><h2>No matching recordings</h2>
            <p className="muted">Clear the active filters to return to all imported recordings.</p>
          </div>}
          <div className="pagination">
            <span>Page {currentPage} of {pageCount} · {PAGE_SIZE} records per page</span>
            <div>
              <button type="button" aria-label="Previous page" className="icon-button" disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}><ChevronLeft size={17} /></button>
              <button type="button" aria-label="Next page" className="icon-button" disabled={currentPage >= pageCount}
                onClick={() => setPage(currentPage + 1)}><ChevronRight size={17} /></button>
            </div>
          </div>
        </section>
      )}
      {detail && <RecordDetail key={detail.key} record={detail} onClose={() => setSelected(null)} />}
    </>
  );
}

export default function RecordingsPage() {
  return <Suspense fallback={<p role="status">Opening recording filters…</p>}><RecordingList /></Suspense>;
}
