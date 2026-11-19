'use server';
// A person changes their own password. PostgreSQL checks the current one and saves the new one only as a bcrypt hash
// (function change_password). All other phones and computers of that person are logged out.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { asUser } from '@/lib/db';
import { getSession, SESSION_COOKIE } from '@/lib/session';

export type PasswordState = { error: string; done: boolean };

export async function changePassword(_before: PasswordState, form: FormData): Promise<PasswordState> {
  const s = await getSession();
  if (!s) redirect('/login');
  const field = (k: string) => String(form.get(k) ?? '');
  if (field('new') !== field('again')) return { error: 'The two new passwords are not the same. Please type them again.', done: false };
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  let ok: boolean;
  try {
    [{ ok }] = await asUser(s.userId, (q) => q<{ ok: boolean }>('select change_password($1, $2, $3) as ok', [field('current'), field('new'), token]));
  } catch (e) {
    // SL001 = the database explains in a plain sentence what is wrong with the new password
    const err = e as { code?: string; message: string };
    return { error: err.code === 'SL001' ? err.message : 'Something went wrong. Please try again.', done: false };
  }
  if (!ok) return { error: 'The current password is not right.', done: false };
  // after the first login the person goes on to their own page
  if (s.mustChange) redirect('/start');
  return { error: '', done: true };
}
