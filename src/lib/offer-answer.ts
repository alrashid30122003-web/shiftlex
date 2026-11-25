// Answering a cover offer, used by the buttons on My week and in the Inbox. NOT in a 'use server' file on purpose:
// it takes the logged-in person as an argument, and a server action could be called from the browser with any value.
import { asUser } from './db';
import { addDays } from './dates';
import { checkWorker, type WorkShift } from './rules/rules';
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
        const mine = await q<WorkShift>('select id, worker_id, day, start_time, end_time, kind, rate, station_id from v_shifts where worker_id = $1 and day between $2 and $3',
          [s.workerId, addDays(o.day, -7), addDays(o.day, 7)]);
        const problems = checkWorker([...mine, { id: 'offer', worker_id: s.workerId, day: o.day, start_time: o.start_time, end_time: o.end_time, kind: 'cover', rate: o.rate }],
          { from: o.day, to: o.day }).filter((v) => v.level === 'error');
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
