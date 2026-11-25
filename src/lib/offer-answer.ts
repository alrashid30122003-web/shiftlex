// Answering a cover offer, used by the buttons on My week and in the Inbox. NOT in a 'use server' file on purpose:
// it takes the logged-in person as an argument, and a server action could be called from the browser with any value.
import { asUser, type Query } from './db';
import { addDays } from './dates';
import { checkWorker, type Violation, type WorkShift } from './rules/rules';
import { breakMinutes, type BreakRule } from './rotation';
import { oneLine } from './rules/messages';
import { SYSTEM_USER, sendNextOffer } from './cover';
import { texts } from './worker-texts';
import type { Session } from './session';

// Before accepting, the rules engine checks the worker's own week once more. result: 'accepted' | 'declined' |
// 'expired' | '' (not answered: closed, or the rules said no).
export async function answerOfferFor(s: Session, offerId: string, accept: boolean): Promise<{ msg: string; result: string }> {
  const t = texts(s.lang);
  let msg: string, coverId = '', result = '';
  try {
    msg = await asUser(s.userId, async (q) => {
      const [o] = await q("select * from offers where id = $1 and status = 'pending'", [offerId]);
      if (!o) return t.offerClosed;
      coverId = o.cover_id;
      if (accept) {
        const problems = await offerProblems(q, s.workerId!, o);
        if (problems.length) return t.offerCannot(problems.map((v) => oneLine(v)).join(' '));
      }
      const [{ r }] = await q('select answer_offer($1, $2) as r', [offerId, accept]);
      result = r;
      return r === 'accepted' ? t.offerAccepted : r === 'declined' ? t.offerDeclined : t.offerExpired;
    });
    // declined or expired → the system asks the next person in the branch straight away
    if (result === 'declined' || result === 'expired') await asUser(SYSTEM_USER, (q) => sendNextOffer(q, coverId, { userId: SYSTEM_USER, role: 'gm' }));
  } catch (e) {
    msg = t.notSaved((e as Error).message);
  }
  return { msg, result };
}

// The work-time rules that taking this offer would break, for this worker. With the unpaid breaks: without them every
// 10:00–22:00 shift counted as 12 hours and a worker in her long week was refused (found on 25 Nov 2026). The offer's
// break follows the rule of the restaurant where the shift is.
type OfferTimes = { day: string; start_time: string; end_time: string; rate: number | string; zone: string };
export async function offerProblems(q: Query, workerId: string, o: OfferTimes | Record<string, unknown>): Promise<Violation[]> {
  const x = o as OfferTimes;
  const mine = await q<WorkShift>('select id, worker_id, day, start_time, end_time, kind, rate, station_id, break_minutes from v_shifts where worker_id = $1 and day between $2 and $3',
    [workerId, addDays(x.day, -7), addDays(x.day, 7)]);
  const [where] = await q<{ break_rule: BreakRule }>(
    'select coalesce((select break_rule from branches where letter = left($1, 1) and group_id = my_group()), (select b.break_rule from branches b join workers w on w.branch_id = b.id where w.id = $2)) as break_rule',
    [x.zone, workerId]);
  const offerBreak = breakMinutes(where?.break_rule ?? null, String(x.start_time).slice(0, 5), String(x.end_time).slice(0, 5));
  return checkWorker([...mine, { id: 'offer', worker_id: workerId, day: x.day, start_time: x.start_time, end_time: x.end_time, kind: 'cover', rate: Number(x.rate), break_minutes: offerBreak }],
    { from: x.day, to: x.day }).filter((v) => v.level === 'error');
}
