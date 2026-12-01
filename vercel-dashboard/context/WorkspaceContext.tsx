'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { applyPreview, EMPTY, previewImport, type Workspace } from '../lib/workspace';
import { loadWorkspace, saveWorkspace, resetWorkspace } from '../lib/storage';
import { TEAM_SESSION_KEY } from '../lib/teamWorkspace';
interface WorkspaceAPI {
  data: Workspace; loading: boolean; saving: boolean; ready: boolean; error: string; notice: string;
  teamId: string; teamName: string; canWrite: boolean; shared: boolean;
  commit: (update: (current: Workspace) => Workspace, success: string) => Promise<boolean>;
  selectProject: (key: string) => void;
  reload: () => Promise<void>;
  reset: () => Promise<boolean>;
}
const Context = createContext<WorkspaceAPI | null>(null);
type TeamResponse = { workspace?: Workspace; team?: { name: string; role: string }; error?: string };

async function loadLocalDemo() {
  const stored = await loadWorkspace();
  const demoEntry = new URLSearchParams(location.search).get('demo') === '1';
  if (!demoEntry || stored.projects.length || stored.revision > 0) return stored;
  const response = await fetch('/api/demo/native');
  if (!response.ok) throw new Error('The sample dataset could not be loaded.');
  const source = await response.text();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  const checksum = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const preview = previewImport(source, {
    source: 'speech-platform', filename: 'native_review_sample.json', projectId: '',
    projectName: 'Synthetic native review', coverage: 'complete', checksum,
  }, stored);
  if (!preview.ok || preview.batch.rejected) throw new Error('The sample dataset could not be prepared.');
  try {
    return await saveWorkspace(applyPreview(stored, preview), stored.revision);
  } catch (failure) {
    const latest = await loadWorkspace();
    if (latest.revision !== stored.revision) return latest;
    throw failure;
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Workspace>(() => structuredClone(EMPTY));
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [ready, setReady] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teamId, setTeamId] = useState('');
  const [shared, setShared] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const current = useRef(data), locked = useRef(false), readable = useRef(false);
  const team = useRef(''), writeAllowed = useRef(false);
  const reload = useCallback(async () => {
    if (locked.current) return;
    locked.current = true; setLoading(true); setError(''); setNotice(''); readable.current = false; setReady(false);
    try {
      team.current = sessionStorage.getItem(TEAM_SESSION_KEY) ?? '';
      setTeamId(team.current);
      setShared(Boolean(team.current));
      let stored: Workspace;
      if (team.current) {
        const response = await fetch('/api/teams?team=' + encodeURIComponent(team.current));
        const result = await response.json() as TeamResponse;
        if (!response.ok || !result.workspace || !result.team) throw new Error(result.error ?? 'Sign in and open your team from Teams.');
        stored = result.workspace;
        const selected = sessionStorage.getItem(TEAM_SESSION_KEY + ':' + team.current);
        if (selected && stored.projects.some(item => item.key === selected)) stored = { ...stored, selectedProject: selected };
        setTeamName(result.team.name);
        writeAllowed.current = result.team.role === 'lead';
      } else {
        setTeamName('');
        stored = await loadLocalDemo();
        writeAllowed.current = true;
      }
      current.current = stored;
      setData(stored);
      setCanWrite(writeAllowed.current);
      readable.current = true;
      setReady(true);
    }
    catch (failure) {
      if (team.current) {
        writeAllowed.current = false;
        current.current = structuredClone(EMPTY);
        setData(current.current); setCanWrite(false); setTeamName('');
      }
      setError(failure instanceof Error ? failure.message : 'The workspace could not be loaded.');
    }
    finally { setLoading(false); locked.current = false; }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  const commit = useCallback(async (update: (workspace: Workspace) => Workspace, success: string) => {
    if (locked.current || !readable.current || !writeAllowed.current) return false;
    locked.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const next = update(current.current);
      let saved: Workspace;
      if (team.current) {
        const payload = JSON.stringify({ action: 'save', team: team.current, workspace: next });
        if (new Blob([payload]).size > 3 * 1024 * 1024) throw new Error('The shared snapshot exceeds 3 MiB. Use a smaller export.');
        const response = await fetch('/api/teams', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
        const result = await response.json() as { revision?: number; error?: string };
        if (!response.ok || typeof result.revision !== 'number') throw new Error(result.error ?? 'The shared workspace could not be saved.');
        saved = { ...next, revision: result.revision };
      } else {
        saved = await saveWorkspace(next, current.current.revision);
      }
      current.current = saved; setData(saved); setNotice(success);
      return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Change could not be saved.'); return false; }
    finally { locked.current = false; setSaving(false); }
  }, []);
  const reset = useCallback(async () => {
    if (locked.current || team.current) return false;
    locked.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const cleared = await resetWorkspace(readable.current ? current.current.revision : null);
      current.current = cleared; setData(cleared); readable.current = true; setReady(true);
      setNotice('Workspace reset. Your original export files are unchanged.'); return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Reset failed.'); return false; }
    finally { locked.current = false; setSaving(false); }
  }, []);
  function selectProject(key: string) {
    if (!team.current) {
      void commit(workspace => ({ ...workspace, selectedProject: key }), 'Project selection saved.');
    } else if (!locked.current && current.current.projects.some(project => project.key === key)) {
      sessionStorage.setItem(TEAM_SESSION_KEY + ':' + team.current, key);
      current.current = { ...current.current, selectedProject: key };
      setData(current.current);
    }
  }
  return <Context.Provider value={{ data, loading, saving, ready, error, notice, teamId, teamName, shared, canWrite, commit, selectProject, reload, reset }}>{children}</Context.Provider>;
}
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceProvider is required.');
  return value;
}
