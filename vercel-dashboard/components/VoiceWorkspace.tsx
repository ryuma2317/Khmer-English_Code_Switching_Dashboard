'use client';

import Link from 'next/link';
import { AudioLines, Clock3, FileText } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Stat } from '@/components/UI';
import type { AnnotationTotal, VoiceWorkspace } from '@/lib/voice';
import { validWorkspaceId } from '@/lib/voice';
import { APPROVED_TARGET_SECONDS, formatDuration } from '@/lib/workspace';

export async function voiceRequest<T>(query: URLSearchParams, body?: object): Promise<T> {
  const response = await fetch('/api/voice?' + query, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? 'The request failed.');
  return data;
}

export function useVoiceWorkspace(team: string, project = '') {
  const [data, setData] = useState<VoiceWorkspace | null>(null);
  const [problem, setProblem] = useState('');
  const generation = useRef(0);
  const reload = useCallback(async () => {
    if (!team) return;
    const request = ++generation.current;
    const query = new URLSearchParams({ team });
    if (project) query.set('project', project);
    try {
      const result = await voiceRequest<VoiceWorkspace>(query);
      if (request === generation.current) {
        setData(result);
        setProblem('');
      }
    } catch (failure) {
      if (request === generation.current) {
        setData(null);
        setProblem(failure instanceof Error ? failure.message : 'Voice projects could not be loaded.');
      }
    }
  }, [team, project]);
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
  return { voice: data, problem, reload };
}

export function useRecordingProject(team: string) {
  const key = `corpus.recording-project.${team}`;
  const [selection, setSelection] = useState({ key: '', id: '' });
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('project');
    const saved = team ? sessionStorage.getItem(key) : '';
    setSelection({ key, id: validWorkspaceId(requested) ? requested : saved ?? '' });
  }, [key, team]);
  function selectProject(id: string) {
    if (team) sessionStorage.setItem(key, id);
    setSelection({ key, id });
  }
  return [selection.key === key ? selection.id : '', selectProject] as const;
}

export function VoiceSummary({ team }: { team: string }) {
  const { voice, problem } = useVoiceWorkspace(team);
  const [selected, setSelected] = useRecordingProject(team);
  const project = voice?.projects.find(item => item.id === selected) ?? voice?.projects[0];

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
        <label className="dashboard-project-picker">Recording project
          <select value={project.id} onChange={event => setSelected(event.target.value)}>
            {voice.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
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
    {lead && <section className="panel" aria-labelledby="team-report">
      <div className="section-title">
        <h2 id="team-report">Team member report</h2>
        <Link className="text-link" href="/teams">Manage members</Link>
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
                <dd>{formatDuration(Math.max(0, APPROVED_TARGET_SECONDS - annotated))}</dd></div>
            </dl>
          </li>;
        })}
      </ul>
    </section>}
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

function SubmissionProgress({ totals, label }: { totals?: AnnotationTotal; label: string }) {
  const seconds = totals?.annotated_seconds ?? 0;
  const remaining = Math.max(0, APPROVED_TARGET_SECONDS - seconds);
  return <div className="submission-progress">
    <h3>{label}</h3>
    <dl className="submission-metrics">
      <div><dt>Annotated time</dt><dd>{formatDuration(seconds)}</dd></div>
      <div><dt>Target</dt><dd>{formatDuration(APPROVED_TARGET_SECONDS)}</dd></div>
      <div><dt>{totals?.untimed ? 'Remaining from measured time' : 'Remaining'}</dt><dd>{formatDuration(remaining)}</dd></div>
    </dl>
    <progress aria-label="My measured annotation time toward target"
      max={APPROVED_TARGET_SECONDS} value={Math.min(seconds, APPROVED_TARGET_SECONDS)} />
    <p className="helper">{totals ? annotationSummary(totals) : 'Upload an annotation export to start tracking time.'}</p>
    <p className="helper">Time comes from transcript timestamps or a measured duration with completion evidence. Review approval is tracked separately.</p>
  </div>;
}

export function annotationSummary({ count, annotated_seconds, untimed }: Pick<AnnotationTotal, 'count' | 'annotated_seconds' | 'untimed'>) {
  const submitted = `${count.toLocaleString()} submitted ${count === 1 ? 'transcript' : 'transcripts'}`;
  return `${submitted} · ${formatDuration(annotated_seconds)} annotated${untimed ? ` · ${untimed} without usable timing` : ''}`;
}
