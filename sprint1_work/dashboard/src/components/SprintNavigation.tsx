'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AudioLines, FolderSearch, HardDrive, LayoutDashboard, UploadCloud, Users } from 'lucide-react';

const links = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/import', label: 'Import', icon: UploadCloud },
  { href: '/members', label: 'Members', icon: Users },
  { href: '/recordings', label: 'Recordings', icon: FolderSearch },
];

export default function SprintNavigation() {
  const pathname = usePathname();
  return (
    <header className="dashboard-sidebar">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <Link className="dashboard-brand" href="/">
        <span className="brand-mark"><AudioLines size={22} aria-hidden="true" /></span>
        <span><strong>Corpus</strong><small>Khmer–English dataset</small></span>
      </Link>
      <nav aria-label="Main navigation">
        {links.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
            <Icon size={18} aria-hidden="true" />{label}
          </Link>
        ))}
      </nav>
      <div className="sidebar-storage">
        <HardDrive size={18} aria-hidden="true" />
        <div><strong>Local workspace</strong><small>Saved in this browser</small></div>
      </div>
    </header>
  );
}
