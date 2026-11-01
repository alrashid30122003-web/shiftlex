'use server';
// Log in: PostgreSQL checks the password against its bcrypt hash (function login) and returns a session token.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { asUser } from '@/lib/db';
import { SESSION_COOKIE } from '@/lib/session';

export async function login(form: FormData) {
  const email = String(form.get('email') ?? ''), password = String(form.get('password') ?? '');
  const [{ token }] = await asUser(null, (q) => q<{ token: string | null }>('select login($1, $2) as token', [email, password]));
  if (!token) redirect('/login?error=' + encodeURIComponent('Wrong email or password.'));
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 14 * 24 * 3600,
  });
  redirect('/start');
}
