'use server';
// LT / EN at the top of the "How do I…?" page: saved with the login, like on every other page.
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { isLang } from '@/lib/worker-texts';

export async function setHowLang(lang: string) {
  const s = await requireRole('worker', 'manager', 'gm');
  if (isLang(lang)) await asUser(s.userId, (q) => q('select set_my_lang($1)', [lang]));
  redirect('/how');
}
