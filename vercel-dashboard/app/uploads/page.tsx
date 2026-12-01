'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { AudioLines, UploadCloud } from 'lucide-react';
import { PageHeading } from '@/components/UI';
import { useVoiceWorkspace, voiceRequest } from '@/components/VoiceWorkspace';
import { useWorkspace } from '@/context/WorkspaceContext';
import { authConfig } from '@/lib/authConfig';
import { MAX_VOICE_BYTES, VOICE_BUCKET, voiceFormats, voiceMime } from '@/lib/voice';

export default function UploadsPage() {
  const { teamId, loading } = useWorkspace();
  const [projectId, setProjectId] = useState('');
  const { voice, problem, reload } = useVoiceWorkspace(teamId, projectId);
  const [projectName, setProjectName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [player, setPlayer] = useState<{ id: string; url: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = useRef<{ file: File; project: string; id: string } | null>(null);
  const project = voice?.projects.find(item => item.id === projectId) ?? voice?.projects[0];
  const query = new URLSearchParams({ team: teamId });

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
    if (!file || !project) return;
    setError(''); setStatus('');
    if (!voiceMime(file.name) || !file.size || file.size > MAX_VOICE_BYTES) {
      setError('Choose a supported audio file up to 20 MB.'); return;
    }
    const config = authConfig();
    if (!config) { setError('Voice uploads are unavailable.'); return; }
    if (!pending.current || pending.current.file !== file || pending.current.project !== project.id) {
      pending.current = { file, project: project.id, id: crypto.randomUUID() };
    }
    const { id } = pending.current;
    setBusy(true);
    try {
      let uploadError = '';
      try {
        const reservation = await voiceRequest<{ path: string; token: string; mime: string }>(query,
          { action: 'reserve', team: teamId, project: project.id, id, filename: file.name, size: file.size });
        const client = createBrowserClient(config.url, config.key);
        const result = await client.storage.from(VOICE_BUCKET)
          .uploadToSignedUrl(reservation.path, reservation.token, file, { contentType: reservation.mime });
        if (result.error) uploadError = 'The audio could not be uploaded. Retry with this file.';
      } catch (failure) { uploadError = (failure as Error).message; }
      try { await voiceRequest(query, { action: 'complete', team: teamId, id }); }
      catch (failure) {
        if (uploadError) throw new Error(uploadError);
        throw failure;
      }
      setStatus('Voice recording saved to your project.');
      setFile(null);
      pending.current = null;
      if (fileInput.current) fileInput.current.value = '';
      await reload();
    } catch (failure) { setError((failure as Error).message); }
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
    <PageHeading title="Voice uploads" description={voice?.role === 'lead'
      ? 'Upload your own recordings and review contributions across your team.'
      : 'Upload your own recordings and track your contribution.'} />
    {loading ? <p role="status">Loading workspace…</p> : !teamId
      ? <p>Open a shared workspace from <Link className="text-link" href="/teams">Teams</Link> to upload your voice.</p>
      : <>
        {problem && <p role="alert" className="field-error">{problem}</p>}
        {error && <p role="alert" className="field-error">{error}</p>}
        {status && <p role="status" className="notice">{status}</p>}
        {voice?.role === 'lead' && <section className="panel">
          <div className="section-title"><h2>Recording projects</h2></div>
          <form className="inline-form" onSubmit={createProject}>
            <label>New project name<input required maxLength={80} value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
            <button className="button" disabled={busy}>Create project</button>
          </form>
        </section>}
        {voice && (project ? <>
          <section className="panel">
            <div className="section-title"><h2><UploadCloud size={19} aria-hidden="true" /> Upload your recording</h2></div>
            <label>Recording project<select value={project.id} disabled={busy}
              onChange={event => { setProjectId(event.target.value); setPlayer(null); }}>
              {voice.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <form className="inline-form voice-form" onSubmit={upload}>
              <label>Voice file<input ref={fileInput} type="file" required disabled={busy}
                accept={Object.keys(voiceFormats).map(extension => '.' + extension).join(',')}
                onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
              <button className="button primary" disabled={!file || busy}>{busy ? 'Saving…' : 'Upload my voice'}</button>
            </form>
            <p className="helper">Audio files up to 20 MB. Uploads are credited to your signed-in account and counted separately from approved annotation hours.</p>
          </section>
          <section className="panel">
            <div className="section-title"><h2><AudioLines size={19} aria-hidden="true" /> {voice.role === 'lead' ? 'Team recordings' : 'My recordings'}</h2>
              <strong>{project.count.toLocaleString()} {project.count === 1 ? 'upload' : 'uploads'}</strong>
            </div>
            {voice.role === 'lead' && <ul className="mapping-list" aria-label="Upload totals by contributor">
              {voice.contributors.filter(item => item.project_id === project.id).map((item, index) =>
                <li key={item.author + index}><strong>{item.author}</strong><span>{item.count} uploaded</span></li>)}
            </ul>}
            {project.count === 0 ? <p className="muted">There are no voice recordings in this project yet.</p>
              : <ul className="mapping-list" aria-label="Recent voice recordings">
                {voice.uploads.filter(item => item.project_id === project.id).map(item => <li key={item.id}>
                  <strong>{item.filename}</strong><span>{item.author} · {new Date(item.completed_at).toLocaleString()}</span>
                  <button type="button" className="button small voice-listen" onClick={() => void play(item.id)}>Listen</button>
                  {player?.id === item.id && <audio controls autoPlay src={player.url} aria-label={item.filename} />}
                </li>)}
              </ul>}
          </section>
        </> : <p className="muted">A team lead needs to create a recording project before uploads can start.</p>)}
      </>}
  </>;
}
