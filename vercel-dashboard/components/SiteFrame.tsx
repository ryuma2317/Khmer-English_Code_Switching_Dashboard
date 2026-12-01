'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AudioLines } from 'lucide-react';
import ClientProviders, { DashboardContent } from './ClientProviders';
import SprintNavigation from './SprintNavigation';
import { TEAM_SESSION_KEY } from '@/lib/teamWorkspace';

const workspacePaths = new Set(['/dashboard', '/import', '/members', '/recordings', '/teams', '/uploads']);

export function PublicDemoLink({ className = 'button primary', children = 'Explore the demo' }: {
  className?: string; children?: ReactNode;
}) {
  return <a href="/dashboard?demo=1" className={className}
    onClick={() => sessionStorage.removeItem(TEAM_SESSION_KEY)}>{children}</a>;
}

export function SiteFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (workspacePaths.has(path)) return (
    <ClientProviders>
      <div className="dashboard-shell"><SprintNavigation /><DashboardContent>{children}</DashboardContent></div>
    </ClientProviders>
  );
  return (
    <div className="public-shell">
      <header className="public-header">
        <Link href="/" className="public-brand"><span className="brand-mark"><AudioLines size={21} aria-hidden="true" /></span>Corpus</Link>
        <nav aria-label="Site navigation">
          <Link href="/account/login" className="text-link">Sign in</Link>
          <Link href="/account/signup" className="button">Create account</Link>
        </nav>
      </header>
      <main className="public-main">{children}</main>
      <footer className="public-footer">Corpus · Khmer–English speech research</footer>
    </div>
  );
}
