'use server';
// Log in: PostgreSQL checks the password against its bcrypt hash (function login) and returns a session token.
import { redirect } from 'next/navigation';
import { asUser } from '@/lib/db';
import { startSession } from '@/lib/session';

export async function login(form: FormData) {
  const email = String(form.get('email') ?? ''), password = String(form.get('password') ?? '');
  let token: string | null = null, error = 'Wrong email or password.';
  try {
    [{ token }] = await asUser(null, (q) => q<{ token: string | null }>('select login($1, $2) as token', [email, password]));
  } catch (e) {
    // SL001 = the database explains in a plain sentence why not (too many tries, login switched off, one-time password too old)
    const err = e as { code?: string; message: string };
    error = err.code === 'SL001' ? err.message : 'Something went wrong. Please try again.';
  }
  if (!token) redirect('/login?error=' + encodeURIComponent(error));
  await startSession(token);
  redirect('/start');
}
