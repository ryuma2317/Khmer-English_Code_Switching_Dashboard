'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}
export function Stat({ label, value, detail, accent = false, icon }: {
  label: string; value: ReactNode; detail: string; accent?: boolean; icon?: ReactNode;
}) {
  return (
    <article className={`stat ${accent ? 'stat-accent' : ''}`}>
      {icon && <span className="stat-icon" aria-hidden="true">{icon}</span>}
      <p>{label}</p><strong>{value}</strong><span>{detail}</span>
    </article>
  );
}
export function ConfirmDialog({ title, children, onCancel, onConfirm, disabled = false, confirmLabel = 'Confirm reset' }: { title: string; children: ReactNode; onCancel: () => void; onConfirm: () => void; disabled?: boolean; confirmLabel?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); onCancel(); }}><h2>{title}</h2><p>{children}</p><div className="actions"><button autoFocus onClick={onCancel} className="button">Cancel</button><button className="button danger" disabled={disabled} onClick={onConfirm}>{confirmLabel}</button></div></dialog>;
}
