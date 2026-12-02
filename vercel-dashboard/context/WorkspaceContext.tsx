'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { applyPreview, EMPTY, previewImport, type Workspace } from '@/lib/workspace';
import { TEAM_SESSION_KEY } from '@/lib/teamWorkspace';

interface WorkspaceState {
  data: Workspace;
  loading: boolean;
  error: string;
  teamId: string;
  teamName: string;
  shared: boolean;
}

const Context = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>({
    data: EMPTY, loading: true, error: '', teamId: '', teamName: '', shared: false,
  });

  useEffect(() => {
    const controller = new AbortController();
    const teamId = sessionStorage.getItem(TEAM_SESSION_KEY) ?? '';
    async function load() {
      const base = { data: EMPTY, loading: false, error: '', teamId, teamName: '', shared: Boolean(teamId) };
      try {
        if (teamId) {
          const response = await fetch('/api/teams?team=' + encodeURIComponent(teamId), { signal: controller.signal });
          const { team, error } = await response.json();
          if (!response.ok || !team) throw new Error(error ?? 'Sign in and open your team from Teams.');
          setState({ ...base, teamName: team.name });
        } else {
          const response = await fetch('/api/demo/native', { signal: controller.signal });
          if (!response.ok) throw new Error('The demo could not be loaded.');
          const preview = previewImport(await response.text(), {
            source: 'speech-platform', filename: 'native_review_sample.json', projectId: '',
            projectName: 'Sample project', coverage: 'complete',
          }, EMPTY);
          if (!preview.ok) throw new Error('The demo could not be loaded.');
          if (!controller.signal.aborted) setState({ ...base, data: applyPreview(EMPTY, preview) });
        }
      } catch (failure) {
        if (!controller.signal.aborted) setState({ ...base, error: (failure as Error).message });
      }
    }
    setState(current => ({ ...current, teamId, shared: Boolean(teamId) }));
    void load();
    return () => controller.abort();
  }, []);

  return <Context.Provider value={state}>{children}</Context.Provider>;
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error('WorkspaceProvider is missing.');
  return context;
}
