import Link from 'next/link';
import { AudioLines, Clock3, FileSearch, FileText, UploadCloud, Users } from 'lucide-react';
import { PublicDemoLink } from '@/components/SiteFrame';

export default function Home() {
  return (
    <>
      <section className="site-hero">
        <div className="hero-content">
          <p className="hero-kicker">Khmer–English speech research</p>
          <h1>Turn annotation exports into a shared picture of progress.</h1>
          <p>Upload audio or annotations, see each member’s contribution, and track time toward your target.</p>
          <div className="actions">
            <PublicDemoLink />
            <Link href="/teams" className="button">Open Teams</Link>
          </div>
          <p className="hero-note">The public demo uses sample data and opens without an account.</p>
        </div>
        <div className="hero-preview" aria-label="Illustrative dashboard preview">
          <div className="hero-preview-heading"><span className="brand-mark"><AudioLines size={18} aria-hidden="true" /></span>
            <div><strong>Dataset overview</strong><small>Sample project</small></div>
          </div>
          <div className="hero-preview-metrics">
            <article><AudioLines size={18} aria-hidden="true" /><strong>4</strong><span>Audio uploads</span></article>
            <article><FileText size={18} aria-hidden="true" /><strong>3</strong><span>Submitted transcripts</span></article>
          </div>
          <div className="hero-preview-progress">
            <strong>Annotation progress</strong><span>3h annotated toward 10h</span>
            <progress max={10} value={3} aria-label="Three of ten hours annotated" />
          </div>
          <div className="hero-preview-status"><Clock3 size={17} aria-hidden="true" /> 1 recording has unknown duration</div>
        </div>
      </section>
      <section className="site-features" aria-label="How Corpus works">
        <article><UploadCloud size={22} aria-hidden="true" /><h2>Upload files</h2><p>Add audio files and annotation exports to your recording project.</p></article>
        <article><Users size={22} aria-hidden="true" /><h2>Coordinate a team</h2><p>Invite members by email and see their contributions as files arrive.</p></article>
        <article><FileSearch size={22} aria-hidden="true" /><h2>Browse recordings</h2><p>Listen to audio and search submitted Khmer–English transcripts.</p></article>
      </section>
    </>
  );
}
