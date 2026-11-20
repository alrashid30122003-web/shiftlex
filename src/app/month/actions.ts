'use server';
// Buttons on the month-end page. They run on the server as the logged-in manager, so row-level security applies.
import { redirect } from 'next/navigation';
import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { closeMonth, isMonth } from '@/lib/month';
import { SYSTEM_USER, runEscalation } from '@/lib/cover';
import { mondayReminder } from '@/lib/busy';
import { paperReminders } from '@/lib/papers';

const back = (letter: string, month: string, msg: string) => redirect(`/month?branch=${letter}&month=${month}&msg=${encodeURIComponent(msg)}`);

// Close the month: make the documents, store them, record that they went to the accountant.
export async function closeMonthAction(form: FormData) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  const month = String(form.get('month'));
  let msg: string;
  try {
    msg = isMonth(month) ? await asUser(s.userId, (q) => closeMonth(q, { userId: s.userId, name: s.fullName }, letter, month)) : 'Unknown month.';
  } catch (e) {
    msg = `Not closed: ${(e as Error).message}`;
  }
  back(letter, month, msg);
}

// Demo clock: one day forward (the escalation timers run too, as on the schedule page).
export async function nextDay(form: FormData) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  const [moved] = await asUser(s.userId, (q) => q(`update settings set demo_now = demo_now + interval '1 day' where demo_now is not null
                                                   returning to_char(demo_now at time zone 'Europe/Vilnius', 'Dy DD Mon HH24:MI') as t`));
  await asUser(SYSTEM_USER, async (q) => { await runEscalation(q); await mondayReminder(q); await paperReminders(q); });
  back(letter, String(form.get('month')), moved ? `Clock is now ${moved.t}.` : 'The site uses the real clock, so it cannot be moved. Switch to demo mode first.');
}
