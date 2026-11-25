'use server';
// The manager's page for one worker's papers: the facts of the contract. (Files go through /papers/upload.)
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';

// Remove a wrong file for good (the wrong PDF, somebody else's paper). The database checks that the worker belongs to
// this manager's restaurant, deletes the file and keeps one line about the removal in the change log.
export async function removeFile(workerId: string, fileId: string) {
  const s = await requireRole('manager', 'gm');
  let msg: string;
  try {
    msg = (await asUser(s.userId, (q) => q<{ r: string }>('select remove_worker_file($1) as r', [fileId])))[0].r;
  } catch (e) {
    msg = `Not removed: ${(e as Error).message}`;
  }
  redirect(`/staff/papers?worker=${workerId}&msg=${encodeURIComponent(msg)}`);
}

// The health check (form E048: the manager writes "done on" and "next by") or the safety briefing (the day it was given).
export async function setCheck(workerId: string, kind: 'health' | 'safety', form: FormData) {
  const s = await requireRole('manager', 'gm');
  let msg: string;
  try {
    const [{ next }] = await asUser(s.userId, (q) => q<{ next: string }>('select set_worker_check($1, $2, $3, $4) as next',
      [workerId, kind, day(form.get('done')), day(form.get('next'))]));
    msg = `${kind === 'health' ? 'Health check' : 'Safety briefing'} saved. Next by ${next}.`;
  } catch (e) {
    msg = `Not saved: ${(e as Error).message}`;
  }
  redirect(`/staff/papers?worker=${workerId}&msg=${encodeURIComponent(msg)}`);
}

const day = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);

// First day of work, kind of contract, and the holiday days a year. Row-level security lets a manager change only
// the people of their own restaurant.
export async function saveFacts(workerId: string, form: FormData) {
  const s = await requireRole('manager', 'gm');
  const type = form.get('contract_type') === 'fixed' ? 'fixed' : 'permanent';
  const job = ['cook', 'dishwasher', 'bartender', 'administrator', 'other'].includes(String(form.get('job'))) ? String(form.get('job')) : 'cook';
  const leave = Number(form.get('leave_days'));
  let msg: string;
  if (!Number.isFinite(leave) || leave < 0 || leave > 60) msg = 'Not saved: holiday days a year must be a number between 0 and 60.';
  else {
    try {
      const rows = await asUser(s.userId, (q) => q('update workers set started = $2, contract_type = $3, contract_until = $4, leave_days = $5, job = $6 where id = $1 returning id',
        [workerId, day(form.get('started')), type, type === 'fixed' ? day(form.get('contract_until')) : null, leave, job]));
      msg = rows.length ? 'Saved. The worker sees these lines on “My papers”.' : 'Not saved: worker not found.';
    } catch (e) {
      msg = `Not saved: ${(e as Error).message}`;
    }
  }
  redirect(`/staff/papers?worker=${workerId}&msg=${encodeURIComponent(msg)}`);
}
