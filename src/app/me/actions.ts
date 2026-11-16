'use server';
// The worker's buttons. Both real changes happen inside the database (report_sick, answer_offer), which checks
// that the shift / offer really is this worker's.
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { addDays } from '@/lib/dates';
import { checkWorker, type WorkShift } from '@/lib/rules/rules';
import { oneLine } from '@/lib/rules/messages';
import { SYSTEM_USER, sendNextOffer } from '@/lib/cover';

const back = (msg: string) => redirect(`/me?msg=${encodeURIComponent(msg)}`);

// Sick report: immediate, no approval needed.
export async function reportSick(shiftId: string) {
  const s = await requireRole('worker');
  let msg: string;
  try {
    await asUser(s.userId, (q) => q('select report_sick($1)', [shiftId]));
    msg = 'Reported sick. Your manager has been told; get well soon. Remember to see a doctor for the sick-leave certificate.';
  } catch (e) {
    msg = `Not saved: ${(e as Error).message}`;
  }
  back(msg);
}

// Accept or decline a cover offer. Before accepting, the rules engine checks the worker's own week once more.
export async function answerOffer(offerId: string, accept: boolean) {
  const s = await requireRole('worker');
  let msg: string, coverId = '', result = '';
  try {
    msg = await asUser(s.userId, async (q) => {
      const [o] = await q("select * from offers where id = $1 and status = 'pending'", [offerId]);
      if (!o) return 'This offer is no longer open.';
      coverId = o.cover_id;
      if (accept) {
        const mine = await q<WorkShift>('select id, worker_id, day, start_time, end_time, kind, rate, station_id from v_shifts where worker_id = $1 and day between $2 and $3',
          [s.workerId, addDays(o.day, -7), addDays(o.day, 7)]);
        const problems = checkWorker([...mine, { id: 'offer', worker_id: s.workerId, day: o.day, start_time: o.start_time, end_time: o.end_time, kind: 'cover', rate: o.rate }],
          { from: o.day, to: o.day }).filter((v) => v.level === 'error');
        if (problems.length) return `You cannot take this shift. ${problems.map((v) => oneLine(v)).join(' ')}`;
      }
      const [{ r }] = await q('select answer_offer($1, $2) as r', [offerId, accept]);
      result = r;
      return r === 'accepted' ? 'Thank you! The shift is yours, with double pay (2×). Your manager has been told.'
        : r === 'declined' ? 'Declined. That is completely fine — it is never counted against you.'
        : 'Sorry, this offer has expired.';
    });
    // declined or expired → the system asks the next person in the branch straight away
    if (result === 'declined' || result === 'expired') await asUser(SYSTEM_USER, (q) => sendNextOffer(q, coverId, { userId: SYSTEM_USER, role: 'gm' }));
  } catch (e) {
    msg = `Not saved: ${(e as Error).message}`;
  }
  back(msg);
}

// "Leave early or come late": the request is made inside the database, which checks that the shift really is this
// worker's (request_leave). The answer comes back on this page.
export async function sendLeaveRequest(form: FormData) {
  const s = await requireRole('worker');
  let msg: string;
  try {
    const [{ manager }] = await asUser(s.userId, (q) => q('select request_leave($1, $2, $3::time, $4) as manager',
      [String(form.get('shift')), String(form.get('mode')), String(form.get('time')), String(form.get('missing'))]));
    msg = `Sent to ${manager}. You’ll get an answer here.`;
  } catch (e) {
    msg = `Not sent. ${(e as Error).message}.`;
  }
  back(msg);
}

