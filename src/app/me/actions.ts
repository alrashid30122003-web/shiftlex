'use server';
// The worker's buttons. Every real change happens inside the database (report_sick, answer_offer, request_leave,
// request_holiday, contract_read, set_my_lang), which checks that the thing really is this worker's.
// The answers are written in the worker's language (src/lib/worker-texts.ts).
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { answerOfferFor } from '@/lib/offer-answer';
import { asUser } from '@/lib/db';
import { sendHoliday } from '@/lib/holiday';
import { holidayError, isLang, texts } from '@/lib/worker-texts';

const to = (path: string, msg: string, hash = '') => redirect(`${path}${path.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}${hash}`);
const back = (msg: string) => to('/me', msg);
const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) ? v : null);

// "I'm sick": one or several of my coming days at once. Immediate, no approval, and no reason is asked.
export async function reportSickDays(form: FormData) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const ids = [...new Set(form.getAll('shift').map(uuid).filter((x): x is string => x !== null))];
  let msg: string;
  if (ids.length === 0) msg = t.sickPick;
  else {
    try {
      // all days or none: if one of them cannot be reported, nothing is saved
      await asUser(s.userId, async (q) => { for (const id of ids) await q('select report_sick($1)', [id]); });
      msg = t.sickDone;
    } catch (e) {
      msg = t.notSaved((e as Error).message);
    }
  }
  back(msg);
}

// Accept or decline a cover offer (the buttons on My week). The Inbox uses answerOfferFor below.
export async function answerOffer(offerId: string, accept: boolean) {
  const s = await requireRole('worker');
  back((await answerOfferFor(s, offerId, accept)).msg);
}



// "Leave early or come late": the request is made inside the database, which checks that the shift really is this
// worker's (request_leave). The answer comes back on this page.
export async function sendLeaveRequest(form: FormData) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  let msg: string;
  try {
    const [{ manager }] = await asUser(s.userId, (q) => q('select request_leave($1, $2, $3::time, $4) as manager',
      [String(form.get('shift')), String(form.get('mode')), String(form.get('time')), String(form.get('missing'))]));
    msg = t.sentTo(manager);
  } catch (e) {
    msg = t.notSent(`${(e as Error).message}.`);
  }
  to('/requests', msg, '#mine');
}

// The language switch (LT / EN): remembered with the login, so it is the same on every phone the worker uses.
export async function setLang(lang: string, backTo: string) {
  const s = await requireRole('worker');
  if (isLang(lang)) await asUser(s.userId, (q) => q('select set_my_lang($1)', [lang]));
  redirect(/^\/(me|papers|requests|inbox)$/.test(backTo) ? backTo : '/me');
}

// "I've read it" under the contract: the time is saved, once.
export async function readContract(fileId: string) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  let msg: string;
  try {
    await asUser(s.userId, (q) => q('select contract_read($1)', [fileId]));
    msg = t.readSaved;
  } catch (e) {
    msg = t.notSaved((e as Error).message);
  }
  to('/papers', msg);
}

// Ask for holiday: the working days are counted, the written request is made and both are stored in one step.
export async function sendHolidayRequest(form: FormData) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const day = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : '');
  const from = day(form.get('from')), until = day(form.get('to'));
  const paid = form.get('paid') !== 'no';   // "unpaid day off" does not use the holiday days
  let msg: string;
  if (!from || !until) msg = t.notSent(t.holidayErrors.order);
  else {
    try {
      const manager = await asUser(s.userId, (q) => sendHoliday(q, s.workerId!, from, until, paid));
      msg = `${t.writtenMade} ${t.sentTo(manager)}`;
    } catch (e) {
      msg = t.notSent(holidayError(t, (e as Error).message));
    }
  }
  to('/requests', msg, '#mine');
}
