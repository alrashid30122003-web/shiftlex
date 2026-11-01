'use server';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';

export async function markAllRead() {
  const s = await requireRole('worker', 'manager', 'gm');
  await asUser(s.userId, (q) => q('update notifications set read_at = app_now() where read_at is null and (to_user = app_user() or to_worker = my_worker())'));
  redirect('/inbox');
}
