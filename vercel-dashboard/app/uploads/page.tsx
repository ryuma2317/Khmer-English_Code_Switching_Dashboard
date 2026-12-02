'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { AudioLines, UploadCloud } from 'lucide-react';
import { ConfirmDialog, PageHeading } from '@/components/UI';
import { annotationSummary, useUploadProject, voiceRequest } from '@/components/VoiceWorkspace';
import { useWorkspace } from '@/context/WorkspaceContext';
import { authConfig } from '@/lib/authConfig';
import { formatDuration } from '@/lib/workspace';
import { MAX_ANNOTATION_BYTES, MAX_RECORDING_SECONDS, MAX_VOICE_BYTES, VOICE_BUCKET, isAnnotationExport, validWorkspaceId, voiceFormats, voiceMime } from '@/lib/voice';

function readDuration(file: File): Promise<number | null> {
  return new Promise(resolve => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    const finish = (duration: number | null) => {
      clearTimeout(timeout);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    const timeout = setTimeout(() => finish(null), 4000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      finish(Number.isFinite(duration) && duration > 0 && duration <= MAX_RECORDING_SECONDS ? duration : null);
    };
    audio.onerror = () => finish(null);
    audio.src = url;
  });
}

export default function UploadsPage() {
  const { teamId, loading } = useWorkspace();
  const { voice, problem, project, select: setProjectId, reload } = useUploadProject();
  const [projectName, setProjectName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [player, setPlayer] = useState<{ id: string; url: string } | null>(null);
  const [deletion, setDeletion] = useState<{ id: string; name: string; kind: 'audio' | 'annotation'; legacy?: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const focusedUpload = useRef('');
  const query = new URLSearchParams({ team: teamId });

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith('upload-') || focusedUpload.current === id) return;
    const row = document.getElementById(id);
    if (!row) return;
    focusedUpload.current = id;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center' });
  }, [voice, project]);

  async function createProject(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setStatus('');
    try {
      const created = await voiceRequest<{ id: string }>(query, { action: 'create-project', team: teamId, name: projectName });
      setProjectId(created.id);
      setProjectName('');
      setStatus('Recording project created.');
      await reload();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || !project || !voice) return;
    setError(''); setStatus('');
    if (isAnnotationExport(file.name)) {
      if (!file.size || file.size > MAX_ANNOTATION_BYTES) { setError('Choose an annotation export up to 3 MB.'); return; }
      setBusy(true);
      try {
        const form = new FormData();
        form.set('team', teamId);
        form.set('project', project.id);
        form.set('file', file);
        const response = await fetch('/api/annotations', { method: 'POST', body: form });
        const result = await response.json() as { error?: string };
        if (!response.ok) throw new Error(result.error ?? 'The export could not be saved.');
        setStatus('Annotation export saved and added to this project.');
        setProjectId(project.id);
        setFile(null);
        if (fileInput.current) fileInput.current.value = '';
        await reload();
      } catch (failure) { setError((failure as Error).message); }
      finally { setBusy(false); }
      return;
    }
    if (!voiceMime(file.name) || !file.size || file.size > MAX_VOICE_BYTES) {
      setError('Choose a supported audio file up to 20 MB.'); return;
    }
    const config = authConfig();
    if (!config) { setError('Voice uploads are unavailable.'); return; }
    setBusy(true);
    try {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
      const fingerprint = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
      const retryKey = JSON.stringify(['corpus.voice-retry', teamId, project.id, voice.viewer_id, file.name, fingerprint]);
      const previous = sessionStorage.getItem(retryKey);
      const id = validWorkspaceId(previous) ? previous : crypto.randomUUID();
      sessionStorage.setItem(retryKey, id);
      const duration = readDuration(file);
      let uploadError = '';
      try {
        const reservation = await voiceRequest<{ path: string; token: string; mime: string }>(query,
          { action: 'reserve', team: teamId, project: project.id, id, filename: file.name, size: file.size, fingerprint });
        const client = createBrowserClient(config.url, config.key);
        const result = await client.storage.from(VOICE_BUCKET)
          .uploadToSignedUrl(reservation.path, reservation.token, file, { contentType: reservation.mime });
        if (result.error) uploadError = 'The audio could not be uploaded. Retry with this file.';
      } catch (failure) { uploadError = (failure as Error).message; }
      try { await voiceRequest(query, { action: 'complete', team: teamId, id, duration: await duration }); }
      catch (failure) {
        if (uploadError) throw new Error(uploadError);
        throw failure;
      }
      setStatus('Voice recording saved to your project.');
      sessionStorage.removeItem(retryKey);
      setProjectId(project.id);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      await reload();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function deleteUpload() {
    if (!deletion) return;
    setBusy(true); setStatus(''); setError('');
    try {
      if (deletion.kind === 'audio') {
        await voiceRequest(query, { action: 'delete', team: teamId, id: deletion.id });
      } else {
        const params = new URLSearchParams({ team: teamId, id: deletion.id });
        const response = await fetch('/api/annotations?' + params, { method: 'DELETE' });
        if (!response.ok) throw new Error((await response.json()).error ?? 'The file could not be deleted.');
      }
      if (player?.id === deletion.id) setPlayer(null);
      setDeletion(null);
      await reload();
      setStatus('Upload deleted and project totals updated.');
    } catch (failure) { setDeletion(null); setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function play(id: string) {
    setError('');
    setPlayer(null);
    try {
      const result = await voiceRequest<{ url: string }>(new URLSearchParams({ team: teamId, recording: id }));
      setPlayer({ id, url: result.url });
    } catch (failure) { setError((failure as Error).message); }
  }

  return <>
    <PageHeading title="Project uploads" description={voice?.role === 'lead'
      ? 'Upload audio or annotation exports and track submissions across your team.'
      : 'Upload audio or annotation exports and track your contribution.'} />
    {loading ? <p role="status">Loading workspace…</p> : !teamId
      ? <p>Open a shared workspace from <Link className="text-link" href="/teams">Teams</Link> to submit your work.</p>
      : <>
        {problem && <p role="alert" className="error-notice">{problem}</p>}
        {error && <p role="alert" className="error-notice">{error}</p>}
        {status && <p role="status" className="notice upload-notice">{status} <Link className="text-link" href="/dashboard">Open Overview</Link></p>}
        {voice?.role === 'lead' && <section className="panel">
          <div className="section-title"><h2>Recording projects</h2></div>
          <form className="inline-form" onSubmit={createProject}>
            <label>New project name<input required maxLength={80} value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
            <button className="button" disabled={busy}>Create project</button>
          </form>
        </section>}
        {voice && (project ? <>
          <section className="panel">
            <div className="section-title"><h2><UploadCloud size={19} aria-hidden="true" /> Submit your work</h2></div>
            <label className="dashboard-project-picker">Recording project<select value={project.id} disabled={busy}
              onChange={event => { setProjectId(event.target.value); setPlayer(null); }}>
              {voice.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <form className="inline-form voice-form" onSubmit={upload}>
              <label>Audio or annotation export<input ref={fileInput} type="file" required disabled={busy}
                accept={[...Object.keys(voiceFormats), 'zip', 'json', 'jsonl'].map(extension => '.' + extension).join(',')}
                onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
              <button className="button primary" disabled={!file || busy}>{busy ? 'Saving…' : 'Submit file'}</button>
            </form>
            <p className="helper">Audio files up to 20 MB. Annotation ZIP, JSON, and JSONL files up to 3 MB. Both are credited to your signed-in account.</p>
          </section>
          <section className="panel">
            <div className="section-title"><h2>{voice.role === 'lead' ? 'Team annotation submissions' : 'My annotation submissions'}</h2></div>
            {voice.annotationFiles.some(item => item.project_id === project.id)
              ? <ul className="file-list">{voice.annotationFiles.filter(item => item.project_id === project.id).map(item =>
                <li key={item.id} id={`upload-${item.id}`} tabIndex={-1}>
                  <div className="file-details"><strong>{item.filename}</strong><span>{item.author} · {annotationSummary(item)}</span></div>
                  {item.owner_id === voice.viewer_id && <div className="file-actions"><button className="button small danger" type="button" disabled={busy}
                    aria-label={`Delete ${item.filename}`}
                    onClick={() => setDeletion({ id: item.id, name: item.filename, kind: 'annotation', legacy: item.legacy })}>Delete</button></div>}
                </li>)}</ul>
              : <p className="muted">There are no annotation submissions in this project yet.</p>}
          </section>
          <section className="panel">
            <div className="section-title"><h2><AudioLines size={19} aria-hidden="true" /> {voice.role === 'lead' ? 'Team recordings' : 'My recordings'}</h2>
              <strong>{project.count.toLocaleString()} {project.count === 1 ? 'upload' : 'uploads'}</strong>
            </div>
            {voice.role === 'lead' && <ul className="mapping-list" aria-label="Upload totals by contributor">
              {voice.contributors.filter(item => item.project_id === project.id).map((item, index) =>
                <li key={item.author + index}><strong>{item.author}</strong><span>{item.count} uploaded</span></li>)}
            </ul>}
            {voice.role === 'lead' && <p className="helper">Each member can delete their own uploads.</p>}
            {project.count === 0 ? <p className="muted">There are no voice recordings in this project yet.</p>
              : <ul className="file-list" aria-label="Recent voice recordings">
                {voice.uploads.filter(item => item.project_id === project.id).map(item => <li key={item.id} id={`upload-${item.id}`} tabIndex={-1}>
                  <div className="file-details"><strong>{item.filename}</strong>
                    <span>{item.author} · {new Date(item.completed_at).toLocaleString()}</span>
                    <span>{item.duration_seconds === null ? 'Duration unavailable' : formatDuration(item.duration_seconds)}</span>
                  </div>
                  <div className="file-actions"><button type="button" className="button small" onClick={() => void play(item.id)}>Listen</button>
                  {item.owner_id === voice.viewer_id && <button className="button small danger" type="button" disabled={busy}
                    aria-label={`Delete ${item.filename}`}
                    onClick={() => setDeletion({ id: item.id, name: item.filename, kind: 'audio' })}>Delete</button>}
                  </div>
                  {player?.id === item.id && <audio controls autoPlay src={player.url} aria-label={item.filename} />}
                </li>)}
              </ul>}
          </section>
        </> : <p className="muted">A team lead needs to create a recording project before uploads can start.</p>)}
      </>}
    {deletion && <ConfirmDialog title="Delete this upload?" confirmLabel="Delete upload" disabled={busy}
      onCancel={() => { if (!busy) setDeletion(null); }} onConfirm={() => void deleteUpload()}>
      {deletion.legacy ? 'This removes the entire group of earlier annotations. They were saved together before individual file tracking.'
        : `Delete ${deletion.name} from this project? Its time will be removed from your totals.`}
    </ConfirmDialog>}
  </>;
}
