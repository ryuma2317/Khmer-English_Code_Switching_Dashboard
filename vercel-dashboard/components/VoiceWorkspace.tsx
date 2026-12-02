'use client';

import Link from 'next/link';
import { AudioLines, Clock3, FileText } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Stat } from '@/components/UI';
import type { AnnotationTotal, VoiceWorkspace } from '@/lib/voice';
import { ANNOTATION_TARGET_SECONDS, validWorkspaceId } from '@/lib/voice';
import { formatDuration, object, type Workspace } from '@/lib/workspace';
import { useWorkspace } from '@/context/WorkspaceContext';

export async function voiceRequest<T>(query: URLSearchParams, body?: object): Promise<T> {
  const response = await fetch('/api/voice?' + query, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? 'The request failed.');
  return data;
}

export function useVoiceWorkspace(team: string, project = '', details = false) {
  const [data, setData] = useState<VoiceWorkspace | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [problem, setProblem] = useState('');
  const generation = useRef(0);
  const reload = useCallback(async () => {
    if (!team) return;
    const request = ++generation.current;
    const query = new URLSearchParams({ team });
    if (project) query.set('project', project);
    if (project && details) query.set('details', '1');
    try {
      const result = await voiceRequest<VoiceWorkspace>(query);
      if (request === generation.current) {
        setData(result);
        setLoadedKey(`${team}:${project}:${details}`);
        setProblem('');
      }
    } catch (failure) {
      if (request === generation.current) {
        setData(null);
        setProblem(failure instanceof Error ? failure.message : 'Voice projects could not be loaded.');
      }
    }
  }, [team, project, details]);
  useEffect(() => {
    void reload();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, 20000);
    window.addEventListener('focus', reload);
    return () => {
      ++generation.current;
      clearInterval(timer);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);
  return { voice: data, problem, reload, current: loadedKey === `${team}:${project}:${details}` };
}

export function useRecordingProject(team: string) {
  const key = `corpus.recording-project.${team}`;
  const [selection, setSelection] = useState({ key: '', id: '' });
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('project');
    const saved = team ? sessionStorage.getItem(key) : '';
    setSelection({ key, id: validWorkspaceId(requested) ? requested : saved ?? '' });
  }, [key, team]);
  const selectProject = useCallback((id: string) => {
    if (team) sessionStorage.setItem(key, id);
    setSelection({ key, id });
  }, [key, team]);
  return [selection.key === key ? selection.id : '', selectProject] as const;
}

function demoProject(data: Workspace): VoiceWorkspace {
  const viewer_id = 'demo';
  const selected = data.projects.find(project => project.key === data.selectedProject) ?? data.projects[0];
  const project = { id: selected?.key ?? 'demo', name: 'Sample project', count: 0, recorded_seconds: 0, untimed_recordings: 0 };
  const records = data.recordings.filter(row => row.projectKey === project.id && row.transcript.trim()).map((row, index) => {
    const segments = object(object(row.raw).annotation).segments;
    const intervals = Array.isArray(segments) ? segments.map(object).filter(segment =>
      typeof segment.start === 'number' && typeof segment.end === 'number' && typeof segment.text === 'string' && segment.text.trim()
    ).map(segment => [Number(segment.start), Number(segment.end)]).sort(([a], [b]) => a - b) : [];
    let end = 0, measured = 0;
    for (const [start, stop] of intervals) {
      measured += Math.max(0, stop - Math.max(start, end));
      end = Math.max(stop, end);
    }
    return { id: `demo-${index + 1}`, name: `Sample transcript ${index + 1}`, transcript: row.transcript,
      timed: intervals.length > 0 || row.seconds !== null, seconds: intervals.length ? measured : row.seconds ?? 0 };
  });
  const totals = { project_id: project.id, owner_id: viewer_id, author: 'Demo member', count: records.length,
    annotated_seconds: records.reduce((total, row) => total + row.seconds, 0),
    untimed: records.filter(row => !row.timed).length, updated_at: selected?.lastImport ?? '' };
  return { viewer_id, role: 'member', projects: [project], contributors: [], members: [], uploads: [],
    annotations: [totals], myAnnotations: [totals],
    annotationFiles: [{ ...totals, id: 'demo-file', filename: 'Sample annotations', legacy: false, records }] };
}

export function useUploadProject(details = false) {
  const { teamId, data, loading, error } = useWorkspace();
  const [selected, setSelected] = useRecordingProject(teamId);
  const { voice, problem, reload, current } = useVoiceWorkspace(teamId, selected, details);
  const workspace = teamId ? voice : loading ? null : demoProject(data);
  const project = workspace?.projects.find(item => item.id === selected) ?? workspace?.projects[0];
  useEffect(() => {
    if (teamId && project && selected !== project.id) setSelected(project.id);
  }, [teamId, project, selected, setSelected]);
  return { voice: workspace, project, select: setSelected, problem: error || problem, reload, teamId,
    loadingDetails: Boolean(teamId && details && project && (!current || project.id !== selected)) };
}

export function ProjectPicker({ voice, project, select }: {
  voice: VoiceWorkspace; project: VoiceWorkspace['projects'][number]; select: (id: string) => void;
}) {
  return <label className="dashboard-project-picker">Recording project
    <select value={project.id} onChange={event => select(event.target.value)}>
      {voice.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </label>;
}

export function VoiceSummary() {
  const { voice, problem, project, select } = useUploadProject();

  if (problem) return <section className="panel"><p role="alert" className="field-error">{problem}</p></section>;
  if (!voice) return <section className="panel"><p role="status">Loading project progress…</p></section>;
  if (!project) return <section className="panel">
    <h2>No recording projects yet</h2>
    <p className="helper">{voice.role === 'lead' ? 'Create a recording project so your team can start uploading.'
      : 'Your team lead can create a project and then you can submit your work.'}</p>
    {voice.role === 'lead' && <Link className="button small dashboard-action" href="/uploads">Set up a project</Link>}
  </section>;

  const mine = voice.myAnnotations.find(row => row.project_id === project.id);
  const annotations = voice.annotations.filter(row => row.project_id === project.id);
  const recordings = voice.contributors.filter(row => row.project_id === project.id);
  const lead = voice.role === 'lead';
  const totals = annotations.reduce((sum, row) => ({
    count: sum.count + row.count, annotated_seconds: sum.annotated_seconds + row.annotated_seconds, untimed: sum.untimed + row.untimed,
  }), { count: 0, annotated_seconds: 0, untimed: 0 });
  const recent = voice.uploads.filter(row => row.project_id === project.id).slice(0, 5);
  const latest = [...annotations.map(row => row.updated_at), ...recordings.map(row => row.last_upload)]
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const active = voice.members.filter(member => annotations.some(row => row.owner_id === member.id)
    || recordings.some(row => row.owner_id === member.id)).length;

  return <>
    <section className="panel project-dashboard" aria-labelledby="project-dashboard">
      <div className="section-title dashboard-title">
        <div>
          <h2 id="project-dashboard">{lead ? 'Team project dashboard' : 'My project dashboard'}</h2>
          {latest && <p className="helper">Latest submission {new Date(latest).toLocaleString()}</p>}
        </div>
        <ProjectPicker voice={voice} project={project} select={select} />
      </div>
      <div className="stats-grid project-metrics">
        <Stat icon={<Clock3 size={19} />} label={lead ? 'Team annotated time' : 'Annotated time'}
          value={formatDuration(totals.annotated_seconds)} accent
          detail={totals.untimed ? `${totals.untimed} without usable timing` : 'Time covered by submitted transcripts'} />
        <Stat icon={<FileText size={19} />} label="Submitted transcripts" value={totals.count.toLocaleString()}
          detail={lead ? `${active} of ${voice.members.length} members have submitted work` : 'Unique records in this project'} />
        <Stat icon={<AudioLines size={19} />} label="Uploaded audio time" value={formatDuration(project.recorded_seconds)}
          detail={`${project.count} uploaded${project.untimed_recordings ? ` · ${project.untimed_recordings} without a duration` : ''}`} />
      </div>
      <SubmissionProgress totals={mine} label={lead ? 'My annotation progress' : 'My progress toward 10 hours'} />
    </section>
    {lead && <MemberReport voice={voice} project={project} />}
    {recent.length > 0 && <section className="panel recent-audio-panel" aria-labelledby="recent-audio">
      <div className="section-title"><h2 id="recent-audio">Recent audio uploads</h2>
        <Link className="text-link" href={`/uploads?project=${encodeURIComponent(project.id)}`}>View project uploads</Link>
      </div>
      <ul className="contribution-list recent-audio">
        {recent.map(item => <li key={item.id}>
          <div className="contribution-name"><strong>{item.filename}</strong>
            <span>{item.author} · {new Date(item.completed_at).toLocaleString()}</span></div>
          <span>{item.duration_seconds === null ? 'Duration unavailable' : formatDuration(item.duration_seconds)}</span>
        </li>)}
      </ul>
    </section>}
  </>;
}

export function MemberReport({ voice, project }: {
  voice: VoiceWorkspace; project: VoiceWorkspace['projects'][number];
}) {
  const annotations = voice.annotations.filter(row => row.project_id === project.id);
  const recordings = voice.contributors.filter(row => row.project_id === project.id);
  if (voice.role === 'member') return <section className="panel">
    <div className="section-title"><h2>My contribution</h2><button className="button small" onClick={() => downloadMemberProgress(voice, project)}>Download progress CSV</button></div>
    <SubmissionProgress totals={annotations[0]} label="My annotation progress" />
    <p className="helper">{project.count} audio uploads · {formatDuration(project.recorded_seconds)} recorded</p>
  </section>;
  return <section className="panel" aria-labelledby="team-report">
      <div className="section-title">
        <h2 id="team-report">Team member report</h2>
        <div className="section-actions"><button className="button small" onClick={() => downloadMemberProgress(voice, project)}>Download progress CSV</button><Link className="text-link" href="/teams">Manage members</Link></div>
      </div>
      <p className="helper">Activity for {project.name}, including members who haven’t uploaded yet.</p>
      <ul className="contribution-list" aria-label="Progress by member">
        {voice.members.map(member => {
          const submitted = annotations.find(row => row.owner_id === member.id);
          const uploaded = recordings.filter(row => row.owner_id === member.id);
          const count = uploaded.reduce((sum, row) => sum + row.count, 0);
          const audio = uploaded.reduce((sum, row) => sum + row.recorded_seconds, 0);
          const untimedAudio = uploaded.reduce((sum, row) => sum + row.untimed_recordings, 0);
          const annotated = submitted?.annotated_seconds ?? 0;
          const updated = [submitted?.updated_at, ...uploaded.map(row => row.last_upload)]
            .filter((date): date is string => Boolean(date)).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
          return <li key={member.id}>
            <div className="contribution-name"><strong>{member.name}{member.id === voice.viewer_id ? ' (you)' : ''}</strong>
              <span>{updated ? `Last submission ${new Date(updated).toLocaleDateString()}` : 'No submissions yet'}</span></div>
            <dl className="contribution-metrics">
              <div><dt>Annotations</dt><dd>{submitted?.count ?? 0} · {formatDuration(annotated)}</dd>
                {!!submitted?.untimed && <small>{submitted.untimed} without timing</small>}</div>
              <div><dt>Audio uploads</dt><dd>{count} · {formatDuration(audio)}</dd>
                {untimedAudio > 0 && <small>{untimedAudio} without timing</small>}</div>
              <div><dt>{submitted?.untimed ? 'Remaining from measured time' : 'Annotation time left'}</dt>
                <dd>{formatDuration(Math.max(0, ANNOTATION_TARGET_SECONDS - annotated))}</dd></div>
            </dl>
          </li>;
        })}
      </ul>
    </section>;
}

function downloadMemberProgress(voice: VoiceWorkspace, project: VoiceWorkspace['projects'][number]) {
  const people = voice.role === 'lead' ? voice.members : [{ id: voice.viewer_id,
    name: voice.myAnnotations.find(row => row.project_id === project.id)?.author ?? 'My account' }];
  const escape = (value: string | number) => {
    const text = String(value);
    return '"' + (/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  const rows = [['Project', 'Member', 'Transcripts', 'Annotated seconds', 'Target seconds',
    'Remaining seconds', 'Audio files', 'Audio seconds']];
  for (const person of people) {
    const annotations = voice.annotations.find(row => row.owner_id === person.id && row.project_id === project.id);
    const audio = voice.contributors.filter(row => row.owner_id === person.id && row.project_id === project.id);
    const seconds = annotations?.annotated_seconds ?? 0;
    rows.push([project.name, person.name, String(annotations?.count ?? 0), String(seconds), String(ANNOTATION_TARGET_SECONDS),
      String(Math.max(0, ANNOTATION_TARGET_SECONDS - seconds)), String(audio.reduce((sum, row) => sum + row.count, 0)),
      String(audio.reduce((sum, row) => sum + row.recorded_seconds, 0))]);
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF', rows.map(row => row.map(escape).join(',')).join('\r\n')],
    { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'corpus-progress.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SubmissionProgress({ totals, label }: { totals?: AnnotationTotal; label: string }) {
  const seconds = totals?.annotated_seconds ?? 0;
  const remaining = Math.max(0, ANNOTATION_TARGET_SECONDS - seconds);
  return <div className="submission-progress">
    <h3>{label}</h3>
    <dl className="submission-metrics">
      <div><dt>Annotated time</dt><dd>{formatDuration(seconds)}</dd></div>
      <div><dt>Target</dt><dd>{formatDuration(ANNOTATION_TARGET_SECONDS)}</dd></div>
      <div><dt>{totals?.untimed ? 'Remaining from measured time' : 'Remaining'}</dt><dd>{formatDuration(remaining)}</dd></div>
    </dl>
    <progress aria-label="My measured annotation time toward target"
      max={ANNOTATION_TARGET_SECONDS} value={Math.min(seconds, ANNOTATION_TARGET_SECONDS)} />
    <p className="helper">{totals ? annotationSummary(totals) : 'Upload an annotation export to start tracking time.'}</p>
    <p className="helper">Annotation time uses transcript timestamps or the recording duration supplied by the file.</p>
  </div>;
}

export function annotationSummary({ count, annotated_seconds, untimed }: Pick<AnnotationTotal, 'count' | 'annotated_seconds' | 'untimed'>) {
  const submitted = `${count.toLocaleString()} submitted ${count === 1 ? 'transcript' : 'transcripts'}`;
  return `${submitted} · ${formatDuration(annotated_seconds)} annotated${untimed ? ` · ${untimed} without usable timing` : ''}`;
}
