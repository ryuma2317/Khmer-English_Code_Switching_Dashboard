import { NextResponse } from 'next/server';
import { serverAuth } from '@/lib/authServer';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const auth = await serverAuth();
  if (code && auth) {
    const { error } = await auth.auth.exchangeCodeForSession(code);
    if (!error) {
      const path = url.searchParams.get('flow') === 'recovery' ? '/account/reset-password' : '/teams';
      return NextResponse.redirect(new URL(path, url.origin), 303);
    }
  }
  return NextResponse.redirect(new URL('/auth/confirm', url.origin), 303);
}
