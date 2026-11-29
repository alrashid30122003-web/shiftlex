import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { asUser } from '@/lib/db';
import { SESSION_COOKIE } from '@/lib/session';

// Log out: the session is ended in the database (expires now) and the cookie is removed.
export async function POST() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await asUser(null, (q) => q('select logout($1)', [token]));
  jar.delete(SESSION_COOKIE);
  // a relative address, so the browser stays on the address it used (see papers/upload/route.ts)
  return new NextResponse(null, { status: 303, headers: { Location: '/login' } });
}
