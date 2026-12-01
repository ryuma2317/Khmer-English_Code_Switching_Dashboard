import Link from 'next/link';
import { redirect } from 'next/navigation';
import { serverAuth } from '@/lib/authServer';

async function verify(form: FormData) {
  'use server';
  const tokenHash = form.get('token_hash');
  const type = form.get('type');
  if (typeof tokenHash === 'string' && (type === 'email' || type === 'recovery')) {
    const auth = await serverAuth();
    if (auth) {
      const { error } = await auth.auth.verifyOtp({ token_hash: tokenHash, type });
      if (!error) redirect(type === 'recovery' ? '/account/reset-password' : '/teams');
    }
  }
  redirect('/auth/confirm');
}

export default async function ConfirmPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token_hash: hash, type } = await searchParams;
  const valid = typeof hash === 'string' && (type === 'email' || type === 'recovery');
  return (
    <section className="account-card standalone-account">
      <h1>{valid ? type === 'recovery' ? 'Continue to reset' : 'Confirm your email' : 'This link is unavailable'}</h1>
      {valid ? (
        <form className="account-form" action={verify}>
          <input type="hidden" name="token_hash" value={hash} />
          <input type="hidden" name="type" value={type} />
          <button className="button primary" type="submit">{type === 'recovery' ? 'Choose a new password' : 'Confirm and open Teams'}</button>
        </form>
      ) : <><p>Sign in if you already confirmed your email, or request a new password link.</p>
        <Link className="text-link" href="/account/forgot-password">Request a password link</Link></>}
    </section>
  );
}
