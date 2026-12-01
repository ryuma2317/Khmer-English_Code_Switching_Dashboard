import { NextResponse } from 'next/server';
import { serverAuth } from '@/lib/authServer';

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return new Response(null, { status: 403 });
  const auth = await serverAuth();
  if (auth) await auth.auth.signOut({ scope: 'local' });
  return NextResponse.redirect(new URL('/', url.origin), 303);
}
