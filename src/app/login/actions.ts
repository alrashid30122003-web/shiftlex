'use server';
// Log in: PostgreSQL checks the password against its bcrypt hash (function login) and returns a session token.
import { redirect } from 'next/navigation';
import { asUser } from '@/lib/db';
import { startSession } from '@/lib/session';

export async function login(form: FormData) {
  const email = String(form.get('email') ?? ''), password = String(form.get('password') ?? '');
  const [{ token }] = await asUser(null, (q) => q<{ token: string | null }>('select login($1, $2) as token', [email, password]));
  if (!token) redirect('/login?error=' + encodeURIComponent('Wrong email or password.'));
  await startSession(token);
  redirect('/start');
}
