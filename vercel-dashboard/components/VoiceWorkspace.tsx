'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnnotationTotal, VoiceWorkspace } from '@/lib/voice';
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

export function VoiceSummary({ team }: { team: string }) {
  const { voice, problem } = useVoiceWorkspace(team);
  return <section className="panel" aria-labelledby="voice-progress">
    <div className="section-title">
      <h2 id="voice-progress">{voice?.role === 'lead' ? 'Team submissions' : 'My submissions'}</h2>
      <Link className="button small" href="/uploads">Open uploads</Link>
    </div>
    {problem ? <p role="alert" className="field-error">{problem}</p> : !voice ? <p role="status">Loading voice projects…</p>
      : voice.projects.length === 0 ? <p className="muted">A team lead can set up a recording project in Uploads.</p>
        : <div className="submission-projects">
          {voice.projects.map(project => {
            const mine = voice.myAnnotations.find(row => row.project_id === project.id);
            const contributors = voice.annotations.filter(row => row.project_id === project.id);
            const teamTotal = contributors.reduce((sum, row) => ({
              count: sum.count + row.count, seconds: sum.seconds + row.seconds, unknown: sum.unknown + row.unknown,
            }), { count: 0, seconds: 0, unknown: 0 });
            return <section className="submission-project" key={project.id}>
              <div className="section-title"><h3>{project.name}</h3>
                <span className="muted">{project.count.toLocaleString()} {project.count === 1 ? 'voice upload' : 'voice uploads'}</span>
              </div>
              {voice.role === 'lead' && <p className="helper"><strong>Team total</strong> · <span>{annotationSummary(teamTotal)}</span></p>}
              <SubmissionProgress totals={mine} label="My annotation submissions" />
              {voice.role === 'lead' && contributors.length > 0 && <details className="submission-contributors">
                <summary>View progress by contributor</summary>
                {contributors.map((row, index) => <SubmissionProgress key={row.author + index} totals={row} label={row.author} />)}
              </details>}
            </section>;
          })}
        </div>}
  </section>;
}

function SubmissionProgress({ totals, label }: { totals?: AnnotationTotal; label: string }) {
  const count = totals?.count ?? 0;
  const seconds = totals?.seconds ?? 0;
  const unknown = totals?.unknown ?? 0;
  const measured = count === 0 || unknown < count;
  const remaining = Math.max(0, APPROVED_TARGET_SECONDS - seconds);
  return <div className="submission-progress">
    <strong>{label}</strong>
    <dl className="submission-metrics">
      <div><dt>Submitted time</dt><dd>{measured ? formatDuration(seconds) : 'Unknown'}</dd></div>
      <div><dt>Target</dt><dd>{formatDuration(APPROVED_TARGET_SECONDS)}</dd></div>
      <div><dt>{unknown && measured ? 'Remaining from measured time' : 'Remaining'}</dt>
        <dd>{measured ? formatDuration(remaining) : 'Unknown'}</dd></div>
    </dl>
    {measured && <progress aria-label={`${label} measured time toward target`}
      max={APPROVED_TARGET_SECONDS} value={Math.min(seconds, APPROVED_TARGET_SECONDS)} />}
    <p className="helper">{count === 0 ? 'Submit an annotation export to start tracking time.'
      : annotationSummary({ count, seconds, unknown })}</p>
  </div>;
}

export function annotationSummary({ count, seconds, unknown }: Pick<AnnotationTotal, 'count' | 'seconds' | 'unknown'>) {
  const submitted = `${count.toLocaleString()} submitted ${count === 1 ? 'transcript' : 'transcripts'}`;
  if (!count) return submitted;
  const time = unknown === count ? 'duration unknown' : `${formatDuration(seconds)} measured`;
  return `${submitted} · ${time}${unknown > 0 && unknown < count ? ` · ${unknown} unknown duration` : ''}`;
}
