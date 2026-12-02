'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { WorkspaceProvider, useWorkspace } from '@/context/WorkspaceContext';

function WorkspaceControls() {
  const { loading, shared, teamName } = useWorkspace();
  return <section className="workspace-controls" aria-label="Workspace controls">
    <div className="workspace-toolbar">
      <div className="workspace-context">
        <span className="workspace-context-label">{shared ? 'Team workspace' : 'Demo workspace'}</span>
        <strong>{loading ? 'Loading…' : shared ? teamName || 'Choose a team' : 'Khmer–English corpus'}</strong>
      </div>
      {shared && <Link className="button small" href="/teams">Switch team</Link>}
    </div>
  </section>;
}
export default function ClientProviders({ children }: { children: ReactNode }) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

export function DashboardContent({ children }: { children: ReactNode }) {
  const path = usePathname();
  return <div className="dashboard-content">{path !== '/teams' && <WorkspaceControls />}
    <main className="dashboard-main" id="main-content">{children}</main></div>;
}
