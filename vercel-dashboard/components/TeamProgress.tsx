import Link from 'next/link';
import { ArrowUpRight, Users } from 'lucide-react';
import { teamProgress } from '../lib/teamProgress';
import { hours, UNATTRIBUTED, type ProjectInfo, type Workspace } from '../lib/workspace';

export function TeamProgress({ workspace, project, memberView = false }: {
  workspace: Workspace; project: ProjectInfo; memberView?: boolean;
}) {
  const rows = teamProgress(workspace, project.key);
  return (
    <section className="panel team-progress" aria-labelledby="team-progress-title">
      <div className="section-title">
        <h2 id="team-progress-title"><Users size={19} aria-hidden="true" /> {memberView ? 'My progress' : 'Team progress'}</h2>
        <Link className="text-link" href="/members">{memberView ? 'View details' : 'Manage members'} <ArrowUpRight size={15} /></Link>
      </div>
      <p className="muted">
        Approved audio by annotation author. Remaining hours use the measured audio in this snapshot.
        {project.coverage !== 'complete' && ' Coverage is limited, so these figures may not reflect the whole project.'}
      </p>
      {!workspace.members.length && (
        <p className="team-progress-empty">Add members and map their source IDs to see each person’s progress.</p>
      )}
      {rows.length > 0 && (
        <ul className="team-rows">
          {rows.map(row => {
            const base = `/recordings?member=${encodeURIComponent(row.id)}&role=annotator`;
            const target = row.target;
            return (
              <li className="team-row" key={row.id}>
                <div>
                  <h3>{row.name}</h3>
                  <span className="muted">{row.count} approved {row.count === 1 ? 'recording' : 'recordings'}</span>
                </div>
                <dl className="team-hours">
                  <div><dt>Known approved</dt><dd>{hours(row.seconds)} h</dd></div>
                  <div>
                    <dt>Remaining</dt>
                    <dd>{row.remaining !== null ? `${hours(row.remaining)} h`
                      : row.id === UNATTRIBUTED ? '—'
                        : target?.seconds === null ? 'Target unset'
                          : !target?.confirmed ? 'Target unconfirmed' : 'Zero target'}</dd>
                  </div>
                </dl>
                <div className="team-followup">
                  {row.awaitingReview > 0 && <span className="badge warn">{row.awaitingReview} awaiting review</span>}
                  {row.missingEvidence > 0 && <span className="badge warn">{row.missingEvidence} with missing evidence</span>}
                  {!row.followUpCount && <span className="muted">No flagged recordings</span>}
                </div>
                <div className="team-links">
                  <Link href={base} className="text-link" aria-label={`Approved recordings for ${row.name}`}>
                    Approved recordings <ArrowUpRight size={14} />
                  </Link>
                  {row.followUpCount > 0 && (
                    <Link href={`${base}&scope=follow-up`} className="text-link" aria-label={`Follow-up recordings for ${row.name}`}>
                      Follow-up recordings <ArrowUpRight size={14} />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
