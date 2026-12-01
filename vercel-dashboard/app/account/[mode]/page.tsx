import { notFound } from 'next/navigation';
import { authConfig } from '@/lib/authConfig';
import { AccountForm, type AccountMode } from './account-form';

const modes = new Set<AccountMode>(['login', 'signup', 'forgot-password', 'reset-password']);

export default async function AccountPage({ params, searchParams }: {
  params: Promise<{ mode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { mode } = await params;
  if (!modes.has(mode as AccountMode)) notFound();
  const query = await searchParams;
  return <AccountForm mode={mode as AccountMode} enabled={Boolean(authConfig())} changed={query.changed === '1'} />;
}
