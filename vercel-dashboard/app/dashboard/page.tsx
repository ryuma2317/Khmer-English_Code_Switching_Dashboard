'use client';

import Link from 'next/link';
import { Upload } from 'lucide-react';
import { PageHeading } from '@/components/UI';
import { VoiceSummary } from '@/components/VoiceWorkspace';
import { useWorkspace } from '@/context/WorkspaceContext';

export default function Overview() {
  const { shared } = useWorkspace();
  return <>
    <PageHeading title={shared ? 'Workspace overview' : 'Dataset overview'}
      description="Track uploaded recordings, annotated time, and progress toward the 10-hour target."
      action={shared && <Link href="/uploads" className="button primary"><Upload size={16} /> Upload files</Link>} />
    <VoiceSummary />
  </>;
}
