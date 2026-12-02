'use client';

import Link from 'next/link';
import { PageHeading } from '@/components/UI';
import { MemberReport, ProjectPicker, useUploadProject } from '@/components/VoiceWorkspace';

export default function MembersPage() {
  const { voice, project, select, problem } = useUploadProject();
  return <>
    <PageHeading title="Member progress" description="See annotated time, remaining time, and audio uploads for the selected project." />
    {problem ? <p className="error-notice" role="alert">{problem}</p> : !voice ? <p role="status">Loading members…</p>
      : !project ? <p>Choose or create a recording project in <Link className="text-link" href="/uploads">Uploads</Link>.</p>
        : <>
          <section className="panel"><ProjectPicker voice={voice} project={project} select={select} /></section>
          <MemberReport voice={voice} project={project} />
        </>}
  </>;
}
