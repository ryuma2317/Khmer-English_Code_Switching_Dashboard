'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { AudioLines, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { PublicDemoLink } from '@/components/SiteFrame';
import { authConfig } from '@/lib/authConfig';
import { TEAM_SESSION_KEY } from '@/lib/teamWorkspace';

export type AccountMode = 'login' | 'signup' | 'forgot-password' | 'reset-password';
const content = {
  login: { title: 'Welcome back', text: 'Sign in to your team workspace.', button: 'Sign in' },
  signup: { title: 'Create your account', text: 'Use the email where you receive team invitations.', button: 'Create account' },
  'forgot-password': { title: 'Reset your password', text: 'We’ll send a reset link to your account email.', button: 'Send reset link' },
  'reset-password': { title: 'Choose a new password', text: 'Use at least 12 characters for your new password.', button: 'Save password' },
} as const;

export function AccountForm({ mode, enabled, changed }: {
  mode: AccountMode; enabled: boolean; changed: boolean;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(changed ? 'Password updated. Sign in with your new password.' : '');
  const [visible, setVisible] = useState(false);
  const authenticating = mode === 'login';
  const creating = mode === 'signup';
  const recovering = mode === 'forgot-password';
  const changing = mode === 'reset-password';
  const copy = content[mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const config = authConfig();
    if (!config || busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    if ((creating || changing) && password !== form.get('repeat')) {
      setError('The passwords do not match.');
      return;
    }
    setError(''); setNotice(''); setBusy(true);
    const auth = createBrowserClient(config.url, config.key).auth;
    const callback = new URL('/auth/callback', location.origin);
    try {
      if (authenticating) {
        const { error: problem } = await auth.signInWithPassword({ email, password });
        if (problem?.code === 'email_not_confirmed') throw new Error('Confirm your email before signing in.');
        if (problem) throw new Error('The email or password did not match.');
        sessionStorage.removeItem(TEAM_SESSION_KEY);
        location.assign('/teams');
      } else if (creating) {
        const name = String(form.get('name') ?? '').trim();
        if (!name) throw new Error('Enter your name.');
        const { data, error: problem } = await auth.signUp({
          email, password, options: { data: { display_name: name }, emailRedirectTo: callback.href },
        });
        if (['user_already_exists', 'email_exists'].includes(problem?.code ?? '') || data.user?.identities?.length === 0) {
          throw new Error('An account already uses this email. Sign in or reset your password.');
        }
        if (problem) {
          throw new Error('Account creation could not be completed. Check the form and try again.');
        }
        setNotice('Check your inbox for a confirmation link. If none arrives, try signing in or requesting a password reset.');
      } else if (recovering) {
        callback.searchParams.set('flow', 'recovery');
        const { error: problem } = await auth.resetPasswordForEmail(email, { redirectTo: callback.href });
        if (problem?.status === 429) throw new Error('Please wait before requesting another reset link.');
        setNotice('If the address has an account, check its inbox for a reset link.');
      } else {
        const { error: problem } = await auth.updateUser({ password });
        if (problem) throw new Error('The password could not be changed. Request a fresh reset link.');
        await auth.signOut();
        sessionStorage.removeItem(TEAM_SESSION_KEY);
        location.assign('/account/login?changed=1');
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Try again in a moment.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="account-layout">
      <aside className="account-aside">
        <span className="brand-mark"><AudioLines size={22} aria-hidden="true" /></span>
        <h2>Keep your team’s annotation work in view.</h2>
        <p>One workspace for verified progress, source records and the reviews that still need attention.</p>
        <div className="account-privacy"><LockKeyhole size={18} aria-hidden="true" /> Project uploads are visible to authorized team members.</div>
      </aside>
      <section className="account-card" aria-labelledby="account-title">
        <h1 id="account-title">{copy.title}</h1><p>{copy.text}</p>
        {!enabled && <p className="account-message">Team accounts are unavailable in this preview.{' '}
          <PublicDemoLink className="text-link" />
        </p>}
        {notice && <p role="status" className="account-message">{notice}</p>}
        {error && <p role="alert" className="account-message error">{error}</p>}
        <form className="account-form" method="post" onSubmit={submit}>
          {creating && <label>Your name<input name="name" autoComplete="name" required maxLength={80} /></label>}
          {!changing && <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>}
          {!recovering && <label>{changing ? 'New password' : 'Password'}
            <span className="password-field">
              <input name="password" type={visible ? 'text' : 'password'} required
                minLength={authenticating ? 1 : 12} autoComplete={authenticating ? 'current-password' : 'new-password'} />
              <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible(value => !value)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </span>
          </label>}
          {(creating || changing) && <label>Confirm password<input name="repeat" type={visible ? 'text' : 'password'}
            required minLength={12} autoComplete="new-password" /></label>}
          {authenticating && <Link className="text-link" href="/account/forgot-password">Forgot password?</Link>}
          <button type="submit" className="button primary" disabled={busy || !enabled || !ready}>{busy ? 'Please wait…' : copy.button}</button>
        </form>
        <p className="account-links">
          {authenticating ? <>New to Corpus? <Link href="/account/signup">Create an account</Link></>
            : <Link href="/account/login">Back to sign in</Link>}
        </p>
      </section>
    </div>
  );
}
