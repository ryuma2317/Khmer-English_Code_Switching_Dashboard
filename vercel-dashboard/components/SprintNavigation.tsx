'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AudioLines, FolderSearch, HardDrive, LayoutDashboard, UploadCloud, Users, UsersRound } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

const links = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/import', label: 'Import', icon: UploadCloud },
  { href: '/members', label: 'Members', icon: Users },
  { href: '/recordings', label: 'Recordings', icon: FolderSearch },
  { href: '/uploads', label: 'Voice', icon: AudioLines },
  { href: '/teams', label: 'Teams', icon: UsersRound },
];

export default function SprintNavigation() {
  const pathname = usePathname();
  const { shared, canWrite, loading } = useWorkspace();
  return (
    <header className="dashboard-sidebar">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <Link className="dashboard-brand" href="/dashboard">
        <span className="brand-mark"><AudioLines size={22} aria-hidden="true" /></span>
        <span><strong>Corpus</strong><small>Khmer–English dataset</small></span>
      </Link>
      <nav aria-label="Main navigation">
        {links.filter(link => link.href === '/uploads' ? shared : link.href !== '/import' || !shared || canWrite || loading).map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
            <Icon size={18} aria-hidden="true" />{label}
          </Link>
        ))}
      </nav>
      <div className="sidebar-storage">
        <HardDrive size={18} aria-hidden="true" />
        <div><strong>{shared ? 'Shared workspace' : 'Local demo workspace'}</strong><small>{shared ? 'Synced when you reload' : 'Saved in this browser'}</small></div>
      </div>
    </header>
  );
}
