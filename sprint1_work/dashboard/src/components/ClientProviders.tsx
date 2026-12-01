'use client';
import { useState, type ReactNode } from 'react';
import { Database, RotateCcw, Trash2 } from 'lucide-react';
import { WorkspaceProvider, useWorkspace } from '../context/WorkspaceContext';
import { ConfirmDialog } from './UI';
function WorkspaceControls() {
  const { data, loading, saving, ready, error, notice, commit, reload, reset } = useWorkspace();
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <>
      <section className="workspace-controls" aria-label="Local workspace controls">
        <div className="workspace-toolbar">
          <label className="project-picker">
            <span>Current project</span>
            <select aria-label="Current project" value={data.selectedProject}
              disabled={!ready || loading || saving || !data.projects.length}
              onChange={event => {
                const key = event.target.value;
                void commit(current => ({ ...current, selectedProject: key }), 'Project selection saved.');
              }}>
              <option value="">{data.projects.length ? 'Select a project' : 'No project imported'}</option>
              {data.projects.map(project => <option key={project.key} value={project.key}>{project.name}</option>)}
            </select>
          </label>
          <div className="workspace-actions">
            <span className="workspace-count" role="status"><Database size={15} aria-hidden="true" />
              {loading ? 'Restoring saved workspace…' : saving ? 'Saving workspace…' : data.recordings.length + ' saved recordings'}
            </span>
            <button className="icon-button" type="button" aria-label="Reload saved workspace" title="Reload saved workspace"
              disabled={loading || saving} onClick={() => void reload()}><RotateCcw size={17} aria-hidden="true" /></button>
            <button className="icon-button reset-button" type="button" aria-label="Reset local workspace" title="Reset local workspace"
              disabled={loading || saving} onClick={() => setConfirmReset(true)}><Trash2 size={17} aria-hidden="true" /></button>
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
  return <div className="dashboard-content"><WorkspaceControls /><main className="dashboard-main" id="main-content">{children}</main></div>;
}
