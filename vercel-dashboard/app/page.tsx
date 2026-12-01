import Link from 'next/link';
import { AudioLines, CircleCheck, Clock3, FileSearch, Users, Workflow } from 'lucide-react';
import { PublicDemoLink } from '@/components/SiteFrame';

export default function Home() {
  return (
    <>
      <section className="site-hero">
        <div className="hero-content">
          <p className="hero-kicker">Khmer–English speech research</p>
          <h1>Turn annotation exports into a shared picture of progress.</h1>
          <p>See what’s approved, whose work counts toward the target, and which recordings still need attention.</p>
          <div className="actions">
            <PublicDemoLink />
            <Link href="/teams" className="button">Open Teams</Link>
          </div>
          <p className="hero-note">The public demo uses sample data and opens without an account.</p>
        </div>
        <div className="hero-preview" aria-label="Illustrative dashboard preview">
          <div className="hero-preview-heading"><span className="brand-mark"><AudioLines size={18} aria-hidden="true" /></span>
            <div><strong>Dataset overview</strong><small>Example snapshot</small></div>
          </div>
          <div className="hero-preview-metrics">
            <article><AudioLines size={18} aria-hidden="true" /><strong>4</strong><span>Imported recordings</span></article>
            <article><CircleCheck size={18} aria-hidden="true" /><strong>2</strong><span>Explicitly approved</span></article>
          </div>
          <div className="hero-preview-progress">
            <strong>Annotation progress</strong><span>3 of 4 transcripts complete</span>
            <progress max={4} value={3} aria-label="Three of four transcripts complete" />
          </div>
          <div className="hero-preview-status"><Clock3 size={17} aria-hidden="true" /> 1 recording has unknown duration</div>
        </div>
      </section>
      <section className="site-features" aria-label="How Corpus works">
        <article><Workflow size={22} aria-hidden="true" /><h2>Import and verify</h2><p>Preview an export before saving it. Retained revisions keep conflicting sources inspectable.</p></article>
        <article><Users size={22} aria-hidden="true" /><h2>Coordinate a team</h2><p>Invite members by email and map their annotation identities to the shared workspace.</p></article>
        <article><FileSearch size={22} aria-hidden="true" /><h2>Follow up on evidence</h2><p>Search mixed Khmer–English transcripts and open the records behind a progress total.</p></article>
      </section>
    </>
  );
}
