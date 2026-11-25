'use server';
// The demo button on "Sent messages".
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { fillDemoInbox } from '@/lib/demo-inbox';

export async function fillEglesInbox() {
  const s = await requireRole('manager', 'gm');
  let msg: string;
  try {
    const done = await asUser(s.userId, (q) => fillDemoInbox(q, { userId: s.userId, role: s.role as 'manager' | 'gm' }));
    msg = `Eglė’s Inbox was filled. ${done.join(' ')}`;
  } catch (e) {
    msg = `Not done: ${(e as Error).message}`;
  }
  redirect(`/sent?msg=${encodeURIComponent(msg)}`);
}
