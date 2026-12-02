'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RotateCcw, Trash2 } from 'lucide-react';
import { WorkspaceProvider, useWorkspace } from '../context/WorkspaceContext';
import { ConfirmDialog } from './UI';
function WorkspaceControls() {
  const { data, loading, saving, ready, error, notice, shared, teamName, selectProject, reload, reset } = useWorkspace();
  const path = usePathname();
  const [confirmReset, setConfirmReset] = useState(false);
  const showSnapshot = path !== '/teams' && path !== '/uploads' && (!shared || data.projects.length > 0
    || path === '/import' || path === '/members' || path === '/recordings');
  return (
    <>
      <section className="workspace-controls" aria-label="Workspace controls">
        <div className="workspace-toolbar">
          <div className="workspace-context">
            <span className="workspace-context-label">{shared ? 'Team workspace' : 'Demo workspace'}</span>
            <strong>{loading ? 'Loading…' : shared ? teamName || 'Choose a team' : 'Khmer–English corpus'}</strong>
          </div>
          <div className="workspace-actions">
            {showSnapshot && <label className="project-picker">
              <span>{shared ? 'Annotation snapshot' : 'Current project'}</span>
              <select aria-label={shared ? 'Annotation snapshot' : 'Current project'} value={data.selectedProject}
                disabled={!ready || loading || saving || !data.projects.length}
                onChange={event => selectProject(event.target.value)}>
                <option value="">{data.projects.length ? 'Select a project' : shared ? 'No annotation snapshot' : 'No project imported'}</option>
                {data.projects.map(project => <option key={project.key} value={project.key}>{project.name}</option>)}
              </select>
            </label>}
            {shared && path !== '/teams' && <Link className="button small" href="/teams">Switch team</Link>}
            {path !== '/uploads' && path !== '/teams' &&
              <button className="icon-button" type="button" aria-label="Reload saved workspace" title="Reload saved workspace"
                disabled={loading || saving} onClick={() => void reload()}><RotateCcw size={17} aria-hidden="true" /></button>}
            {!shared && showSnapshot && <button className="icon-button reset-button" type="button" aria-label="Reset local workspace" title="Reset local workspace"
              disabled={loading || saving} onClick={() => setConfirmReset(true)}><Trash2 size={17} aria-hidden="true" /></button>}
          </div>
        </div>
        {error && <div className="alert error" role="alert"><strong>Workspace needs attention.</strong> {error} Retry the action or reload the saved snapshot. Unsaved candidates remain available on the import page.</div>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </section>
      {confirmReset && <ConfirmDialog title="Reset local workspace?" onCancel={() => setConfirmReset(false)}
        onConfirm={() => void reset().then(ok => { if (ok) setConfirmReset(false); })} disabled={saving}>
        This clears saved records, project selection, settings and import history from this browser. Keep your original exports.
      </ConfirmDialog>}
    </>
  );
}
export default function ClientProviders({ children }: { children: ReactNode }) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}

export function DashboardContent({ children }: { children: ReactNode }) {
  const path = usePathname();
  return <div className="dashboard-content">{path !== '/teams' && <WorkspaceControls />}<main className="dashboard-main" id="main-content">{children}</main></div>;
}
