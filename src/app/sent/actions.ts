'use server';
// The two demo buttons on "Sent messages": fill Eglė's Inbox with five example messages, and reset the demo.
import { execFile } from 'node:child_process';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { fillDemoInbox } from '@/lib/demo-inbox';
import { resetDemoState, resetRefusal } from '@/lib/demo-reset';
import { sentTexts } from '@/lib/sent-texts';

export async function fillEglesInbox() {
  const s = await requireRole('manager', 'gm');
  const t = sentTexts(s.lang);
  let msg: string;
  try {
    const done = await asUser(s.userId, (q) => fillDemoInbox(q, { userId: s.userId, role: s.role as 'manager' | 'gm' }, t));
    msg = t.filled(done);
  } catch (e) {
    msg = t.notDone((e as Error).message);
  }
  redirect(`/sent?msg=${encodeURIComponent(msg)}`);
}

// "Yes, wipe it and rebuild the demo": the same as `npm run db:reset:demo`. Checked again here on the server, so a
// page that was open before something of somebody's own was added cannot start it.
export async function resetDemo() {
  const s = await requireRole('manager', 'gm');
  const t = sentTexts(s.lang);
  const no = resetRefusal(await resetDemoState(s.userId), s.demoGroup, t);
  if (no) redirect(`/sent?msg=${encodeURIComponent(t.resetFailed(no))}`);
  let failed: string | null = null;
  try {
    await new Promise<void>((done, fail) =>
      execFile(process.execPath, ['scripts/db-setup.mjs', '--demo'], { cwd: process.cwd(), timeout: 120_000 },
        (e, _out, err) => (e ? fail(new Error(String(err || e.message).trim().split('\n').pop())) : done())));
  } catch (e) {
    failed = (e as Error).message;
  }
  if (failed) redirect(`/sent?msg=${encodeURIComponent(t.resetFailed(failed))}`);
  redirect('/login');   // everyone is logged out: the logins were built again
}
