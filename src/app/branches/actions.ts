'use server';
// The general manager adds another restaurant to their own group. PostgreSQL gives it the next free letter (B, C …)
// and refuses anyone who is not a general manager (function add_branch).
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';

export async function addRestaurant(form: FormData) {
  const s = await requireRole('gm');
  const text = (k: string) => String(form.get(k) ?? '').trim();
  let to: string;
  try {
    const [{ letter }] = await asUser(s.userId, (q) => q<{ letter: string }>('select add_branch($1, $2) as letter', [text('restaurant'), text('company')]));
    to = `/staff?branch=${letter}&msg=${encodeURIComponent(`${text('restaurant')} was added as branch ${letter}. Add its stations and workers here.`)}`;
  } catch (e) {
    const err = e as { code?: string; message: string };
    to = `/branches?msg=${encodeURIComponent(err.code === 'SL001' ? err.message : 'Not saved. Please try again.')}`;
  }
  redirect(to);
}
