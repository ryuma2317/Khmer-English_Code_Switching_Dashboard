import { NextResponse } from 'next/server';
import { serverAuth } from '@/lib/authServer';

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  // The confirmation page uses no-referrer, so its same-origin form can send a null Origin.
  const sameOriginForm = origin === 'null' && fetchSite === 'same-origin';
  if ((fetchSite && fetchSite !== 'same-origin') || (origin && origin !== url.origin && !sameOriginForm)) {
    return new Response(null, { status: 403 });
  }
  const auth = await serverAuth();
  if (auth) await auth.auth.signOut({ scope: 'local' });
  return NextResponse.redirect(new URL('/', url.origin), 303);
}
