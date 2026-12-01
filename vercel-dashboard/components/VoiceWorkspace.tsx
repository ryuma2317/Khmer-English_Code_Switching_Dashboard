'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceWorkspace } from '@/lib/voice';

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
      <h2 id="voice-progress">{voice?.role === 'lead' ? 'Team voice uploads' : 'My voice uploads'}</h2>
      <Link className="button small" href="/uploads">Open voice uploads</Link>
    </div>
    {problem ? <p role="alert" className="field-error">{problem}</p> : !voice ? <p role="status">Loading voice projects…</p>
      : voice.projects.length === 0 ? <p className="muted">A team lead can set up a recording project in Voice uploads.</p>
        : <ul className="mapping-list">
          {voice.projects.map(project => <li key={project.id}><strong>{project.name}</strong>
            <span>{project.count.toLocaleString()} {project.count === 1 ? 'voice upload' : 'voice uploads'}</span></li>)}
        </ul>}
  </section>;
}
