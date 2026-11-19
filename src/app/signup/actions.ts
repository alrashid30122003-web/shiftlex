'use server';
// Sign-up: the owner of a restaurant makes an account. PostgreSQL does all of it in one step (function sign_up):
// a new group, its company, its first restaurant and the owner's login. If anything fails, nothing is half-made.
import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { asUser } from '@/lib/db';
import { startSession } from '@/lib/session';

// what the form shows again after a mistake (never the password)
export type SignupState = { error: string; restaurant: string; company: string; name: string; email: string };

export async function signUp(_before: SignupState, form: FormData): Promise<SignupState> {
  const text = (k: string) => String(form.get(k) ?? '').trim();
  const state: SignupState = { error: '', restaurant: text('restaurant'), company: text('company'), name: text('name'), email: text('email') };
  const password = String(form.get('password') ?? '');
  // a field that people never see: only a program that fills in everything writes into it
  if (text('website')) return { ...state, error: 'Something went wrong. Please try again.' };

  // Every try is counted (at most 5 an hour from one connection). Only a fingerprint of the network address is kept.
  const h = await headers();
  const address = h.get('x-nf-client-connection-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
  const source = createHash('sha256').update(`${process.env.SIGNUP_SALT ?? 'shiftlex-signup'}|${address}`).digest('hex');
  const [{ ok }] = await asUser(null, (q) => q<{ ok: boolean }>('select signup_attempt($1) as ok', [source]));
  if (!ok) return { ...state, error: 'Too many sign-ups from this connection. Please try again in an hour.' };

  let token: string;
  try {
    [{ token }] = await asUser(null, (q) => q<{ token: string }>('select sign_up($1, $2, $3, $4, $5) as token',
      [state.restaurant, state.company, state.name, state.email, password]));
  } catch (e) {
    // SL001 = the database explains in a plain sentence what was typed wrong; anything else is not shown to the visitor
    const err = e as { code?: string; message: string };
    return { ...state, error: err.code === 'SL001' ? err.message : 'Something went wrong. Please try again.' };
  }
  await startSession(token);
  redirect('/start');
}
