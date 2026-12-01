import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { authConfig } from './authConfig';

export async function serverAuth() {
  const config = authConfig();
  if (!config) return null;
  const store = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: changes => {
        try { for (const { name, value, options } of changes) store.set(name, value, options); }
        catch { /* Server components are read-only. The request proxy refreshes their cookies. */ }
      },
    },
  });
}

export async function verifiedUser() {
  const auth = await serverAuth();
  if (!auth) return null;
  const { data, error } = await auth.auth.getUser();
  const user = data.user;
  if (error || !user?.email || !user.email_confirmed_at) return null;
  const name = typeof user.user_metadata?.display_name === 'string'
    ? user.user_metadata.display_name.trim().slice(0, 80) : '';
  return { id: user.id, email: user.email.toLowerCase(), name: name || user.email };
}

export function teamDatabase() {
  const config = authConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!config || !key) return null;
  return createClient(config.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
