import Link from 'next/link';
import { verifiedUser } from '@/lib/authServer';
import { OpenDemo, TeamHub } from './team-hub';
import { PageHeading } from '../../components/UI';

export const dynamic = 'force-dynamic';

export default async function TeamsPage() {
  const user = await verifiedUser();
  return (
    <>
      <PageHeading title="Teams" description="Create a workspace, invite teammates, and track project uploads." />
      {user ? <TeamHub /> : (
        <section className="panel">
          <div className="section-title"><h2>Sign in to join a team</h2></div>
          <p className="muted">Use the same email address your team lead invited. Invitations appear here after you verify your email.</p>
          <div className="actions">
            <Link className="button primary" href="/account/login">Sign in</Link>
            <Link className="button" href="/account/signup">Create account</Link>
            <OpenDemo />
          </div>
        </section>
      )}
    </>
  );
}
