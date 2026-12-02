'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeading } from '@/components/UI';
import { ProjectPicker, useUploadProject, voiceRequest } from '@/components/VoiceWorkspace';
import { formatDuration } from '@/lib/workspace';

const PAGE_SIZE = 25;

export default function RecordingsPage() {
  const { voice, project, select, problem, teamId, loadingDetails } = useUploadProject(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [error, setError] = useState('');
  const [playback, setPlayback] = useState<{ id: string; url: string } | null>(null);

  async function listen(id: string) {
    setError('');
    setPlayback(null);
    try {
      const audio = await voiceRequest<{ url: string }>(new URLSearchParams({ team: teamId, recording: id }));
      setPlayback({ id, url: audio.url });
    } catch (failure) { setError((failure as Error).message); }
  }

  const search = query.trim().toLowerCase();
  const matches = (values: string[]) => values.some(value => value.toLowerCase().includes(search));
  const audio = voice?.uploads.filter(row => row.project_id === project?.id && matches([row.filename, row.author])) ?? [];
  const transcripts = voice?.annotationFiles.filter(file => file.project_id === project?.id).flatMap(file =>
    file.records.filter(row => matches([row.id, row.name, row.transcript, file.author, file.filename]))
      .map(row => ({ row, file }))) ?? [];
  if (sort === 'name') {
    audio.sort((a, b) => a.filename.localeCompare(b.filename));
    transcripts.sort((a, b) => (a.row.name || a.row.id).localeCompare(b.row.name || b.row.id));
  }
  if (sort === 'duration') {
    audio.sort((a, b) => (b.duration_seconds ?? -1) - (a.duration_seconds ?? -1));
    transcripts.sort((a, b) => b.row.seconds - a.row.seconds);
  }
  const more = (filter !== 'transcript' && audio.length > limit) || (filter !== 'audio' && transcripts.length > limit);

  return <>
    <PageHeading title="Recordings" description="Browse uploaded audio and search submitted Khmer–English transcripts." />
    {problem ? <p className="error-notice" role="alert">{problem}</p> : !voice ? <p role="status">Loading recordings…</p>
      : !project ? <p>Choose or create a recording project in <Link className="text-link" href="/uploads">Uploads</Link>.</p>
      : <>
        <section className="panel">
          <div className="section-actions">
            <ProjectPicker voice={voice} project={project} select={id => { setPlayback(null); setLimit(PAGE_SIZE); select(id); }} />
            <label className="dashboard-project-picker">Search recordings
              <input type="search" value={query} onChange={event => { setQuery(event.target.value); setLimit(PAGE_SIZE); }} placeholder="Filename or transcript" />
            </label>
            <label className="dashboard-project-picker">File type
              <select value={filter} onChange={event => { setFilter(event.target.value); setLimit(PAGE_SIZE); }}>
                <option value="all">All</option><option value="audio">Audio</option><option value="transcript">Transcripts</option>
              </select>
            </label>
            <label className="dashboard-project-picker">Sort by
              <select value={sort} onChange={event => { setSort(event.target.value); setLimit(PAGE_SIZE); }}>
                <option value="recent">Most recent</option><option value="name">Name</option><option value="duration">Longest time</option>
              </select>
            </label>
          </div>
        </section>
        {error && <p className="error-notice" role="alert">{error}</p>}
        {loadingDetails && <p role="status">Loading project files…</p>}
        {!loadingDetails && filter !== 'transcript' && <section className="panel">
          <div className="section-title"><h2>Audio recordings</h2><span>{audio.length} found</span></div>
          {audio.length ? <ul className="file-list">
            {audio.slice(0, limit).map(row => <li key={row.id}>
              <div className="file-details"><strong>{row.filename}</strong>
                <span>{row.author} · {row.duration_seconds === null ? 'Duration unavailable' : formatDuration(row.duration_seconds)}</span>
              </div>
              <div className="file-actions">
                <button className="button small" onClick={() => void listen(row.id)}>Listen</button>
                {teamId && row.owner_id === voice.viewer_id && <Link className="button small" href={`/uploads?project=${row.project_id}#upload-${row.id}`}>Manage upload</Link>}
              </div>
              {playback?.id === row.id && <audio controls autoPlay src={playback.url} aria-label={row.filename} />}
            </li>)}
          </ul> : <p className="muted">No audio recordings match.</p>}
        </section>}
        {!loadingDetails && filter !== 'audio' && <section className="panel">
          <div className="section-title"><h2>Submitted transcripts</h2><span>{transcripts.length} found</span></div>
          {transcripts.length ? <ul className="file-list transcript-list">
            {transcripts.slice(0, limit).map(({ row, file }) => <li key={file.id + ':' + row.id}>
              <details>
                <summary>{row.name || row.id}</summary>
                <p className="helper">Recording {row.id} · {file.filename}</p>
                <p className="transcript">{row.transcript}</p>
                {teamId && file.owner_id === voice.viewer_id && <Link className="text-link" href={`/uploads?project=${file.project_id}#upload-${file.id}`}>Manage source upload</Link>}
              </details>
              <span className="muted">{file.author} · {row.timed ? formatDuration(row.seconds) + ' annotated' : 'Timing unavailable'}</span>
            </li>)}
          </ul> : <p className="muted">No submitted transcripts match.</p>}
        </section>}
        {!loadingDetails && more && <button className="button" onClick={() => setLimit(limit + PAGE_SIZE)}>Show more recordings</button>}
      </>}
  </>;
}
