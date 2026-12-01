import Link from 'next/link';
import { ArrowUpRight, Download, Users } from 'lucide-react';
import { remainingLabel, teamProgress, teamProgressCsv } from '../lib/teamProgress';
import { formatDuration, type ProjectInfo, type Workspace } from '../lib/workspace';

export function TeamProgress({ workspace, project, memberView = false }: {
  workspace: Workspace; project: ProjectInfo; memberView?: boolean;
}) {
  const rows = teamProgress(workspace, project.key);
  function downloadProgress() {
    const now = new Date().toISOString();
    const csv = teamProgressCsv(rows, project, now);
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `corpus-progress-${now.slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel team-progress" aria-labelledby="team-progress-title">
      <div className="section-title">
        <h2 id="team-progress-title"><Users size={19} aria-hidden="true" /> {memberView ? 'My progress' : 'Team progress'}</h2>
        <div className="section-actions">
          {!memberView && rows.length > 0 && <button className="button small" type="button" onClick={downloadProgress}>
            <Download size={15} aria-hidden="true" /> Download progress CSV
          </button>}
          <Link className="text-link" href="/members">{memberView ? 'View details' : 'Manage members'} <ArrowUpRight size={15} /></Link>
        </div>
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
            return (
              <li className="team-row" key={row.id}>
                <div>
                  <h3>{row.name}</h3>
                  <span className="muted">{row.count} approved {row.count === 1 ? 'recording' : 'recordings'}</span>
                </div>
                <dl className="team-hours">
                  <div><dt>Known approved</dt><dd>{formatDuration(row.seconds)}</dd></div>
                  <div>
                    <dt>Remaining</dt>
                    <dd>{remainingLabel(row)}</dd>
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
