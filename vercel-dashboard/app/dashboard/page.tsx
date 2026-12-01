'use client';

import Link from 'next/link';
import { ArrowUpRight, AudioLines, CircleCheck, Clock3, FileText, FileWarning, Upload } from 'lucide-react';
import { Badge, Empty, PageHeading, Stat, Tip } from '@/components/UI';
import { TeamProgress } from '@/components/TeamProgress';
import { VoiceSummary } from '@/components/VoiceWorkspace';
import { useWorkspace } from '@/context/WorkspaceContext';
import { contributorMappings, formatDuration, metrics } from '@/lib/workspace';

export default function Overview() {
  const { data, loading, shared, teamId, ready, canWrite } = useWorkspace();
  const project = data.projects.find(item => item.key === data.selectedProject);
  const records = data.recordings.filter(record => record.projectKey === data.selectedProject);
  const totals = metrics(records);
  const savedUnverified = records.filter(record => record.transcript.trim() && !record.completed).length;
  const showSetup = shared && canWrite && (!project || contributorMappings(data, project.key, 'annotator').size === 0);
  const batches = data.batches.filter(batch => batch.projectKeys.includes(data.selectedProject)).slice(-4).reverse();
  const attention = [
    { issue: 'duration', label: 'Missing duration', count: totals.missingDuration, icon: Clock3 },
    { issue: 'transcript', label: 'Completion unverified', count: totals.needsTranscript, icon: FileWarning },
    { issue: 'collector', label: 'Missing collector', count: records.filter(record => !record.collector?.trim()).length, icon: FileWarning },
  ];
  return (
    <>
      <PageHeading title="Dataset overview"
        description="Review team voice uploads and track progress from annotation exports."
        action={(!shared || canWrite) && <Link href="/import" className="button primary"><Upload size={16} /> Import snapshot</Link>} />
      {teamId && ready && <VoiceSummary team={teamId} />}
      {showSetup && <section className="panel" aria-labelledby="team-setup">
        <div className="section-title"><h2 id="team-setup">Set up your team workspace</h2></div>
        <ol className="workspace-steps">
          <li><Link className="text-link" href="/teams">Invite a teammate</Link><span>Open Manage members in Teams and enter their email.</span></li>
          <li><Link className="text-link" href="/uploads">Upload your voice</Link><span>Add your own audio to a team recording project.</span></li>
          <li><Link className="text-link" href="/import">Import annotation results</Link>
            <span>Optional. Use an annotation export to track reviewed transcripts and approved hours.</span></li>
        </ol>
      </section>}
      {loading ? <p role="status">Loading overview…</p> : !project ? <Empty /> : (
        <>
          <div className="snapshot-strip">
            <div><strong>{project.name}</strong><Badge value={project.coverage} /></div>
            {project.lastImport && <span className="muted">Last import {new Date(project.lastImport).toLocaleString()}</span>}
          </div>
          <div className="stats-grid">
            <Stat label="Imported recordings" value={totals.count} detail="Unique recordings in this project" icon={<AudioLines size={19} />} />
            <Stat label="Known audio time" value={formatDuration(totals.seconds)}
              detail={`${totals.seconds.toLocaleString()} s measured · ${totals.missingDuration} with unknown duration`} icon={<Clock3 size={19} />} />
            <Stat label="Completed audio time" value={formatDuration(totals.completedSeconds)}
              detail={`${totals.completed} completed · ${totals.completedUnknown} with unknown duration`} icon={<FileText size={19} />} />
            <Stat label="Approved audio time" value={formatDuration(totals.approvedSeconds)} accent
              detail={`${totals.approved} with explicit approval`} icon={<CircleCheck size={19} />} />
          </div>
          {project.coverage !== 'complete' && <Tip>These totals describe the imported records. The export does not establish coverage of the whole project.</Tip>}
          <TeamProgress workspace={data} project={project} memberView={shared && !canWrite} />
          <div className="overview-grid">
            <section className="panel">
              <div className="section-title"><h2>Annotation progress</h2></div>
              <p>{totals.completed} of {totals.count} imported recordings have verified completion.</p>
              {savedUnverified > 0 && <p className="helper">{savedUnverified} with saved transcript text still need completion evidence.</p>}
              <progress aria-label="Completed transcripts" max={Math.max(1, totals.count)} value={totals.completed} />
              <p className="helper">Hours exclude unknown durations. Approval requires explicit record-level evidence.</p>
              <Link href="/members" className="text-link">View member progress <ArrowUpRight size={16} /></Link>
            </section>
            <section className="panel">
              <div className="section-title">
                <h2>Recordings needing attention</h2>
                <Link href="/recordings?issue=any" className="text-link">{totals.affected} unique recordings</Link>
              </div>
              {attention.map(({ issue, label, count, icon: Icon }) => (
                <Link className="attention-row" href={`/recordings?issue=${issue}`} key={issue}>
                  <span className="attention-symbol"><Icon size={18} /></span>
                  <strong>{label}</strong><b>{count}</b><ArrowUpRight size={16} />
                </Link>
              ))}
            </section>
          </div>
          {(!shared || canWrite) && <section className="panel">
            <div className="section-title">
              <h2>Recent imports</h2>
              <Link className="text-link" href="/import#import-history">View import history <ArrowUpRight size={16} /></Link>
            </div>
            {batches.map(batch => (
              <div className="history-row" key={batch.id}>
                <span className="file-icon"><Upload size={18} /></span>
                <div><strong>{batch.filename}</strong><span>{new Date(batch.at).toLocaleString()}</span></div>
                <div className="history-counts"><b>{batch.added} added</b><span>{batch.updated} updated · {batch.rejected} rejected</span></div>
              </div>
            ))}
          </section>}
        </>
      )}
    </>
  );
}
