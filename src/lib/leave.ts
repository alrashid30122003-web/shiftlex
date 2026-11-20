// Leave early / come late: one worker works only part of a shift, and someone else takes over the remaining hours.
// The worker asks on the phone, the manager says yes or no, the person who takes over gets an ordinary offer.
// Nothing legal is shown on the screens; the reasoning is in the comments here and in the small grey "Why?" line.
//
// After a yes there are two shift rows on that station and day whose times do not overlap (the shortened shift and
// the remaining hours), so "is anybody missing" looks at hours that are not covered, not at whole days.
import type { Query } from './db';
import { getClock } from './clock';
import { HOLIDAYS, addDays, dayLabel, dayMonth, mondayOf } from './dates';
import { breakMinutes, type BreakRule } from './rotation';
import { checkWorker, type WorkShift } from './rules/rules';
import { oneLine } from './rules/messages';
import { rankFor, sendOffer, type Actor, type Candidate } from './cover';

export type Span = { start: string; end: string };   // 'HH:MM'
export type Missing = 'unpaid' | 'holiday' | 'makeup';
export type LeaveAsk = { mode: 'leave' | 'late'; at_time: string; old_start: string; old_end: string };
export type LeaveRow = LeaveAsk & {
  id: string; branch_id: string; worker_id: string; worker_name: string; shift_id: string; day: string; missing: Missing;
  missing_hours: number | null; status: 'waiting' | 'approved' | 'refused'; takeover: 'worker' | 'none' | null;
  takeover_shift_id: string | null; taker_id: string | null; taker_name: string | null; pay_rate: number | null;
  makeup_shift_id: string | null; comment: string | null;
};
export const LEAVE_COLUMNS = `id, branch_id, worker_id, worker_name, shift_id, day::text as day, mode, at_time::text as at_time, old_start::text as old_start,
  old_end::text as old_end, missing, missing_hours::float as missing_hours, status, takeover, takeover_shift_id, taker_id, taker_name, pay_rate::float as pay_rate, makeup_shift_id, comment`;

const hm = (t: string) => t.slice(0, 5);
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const num = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));

// ---------- words ----------
export const shortTime = (t: string) => (t.slice(3, 5) === '00' ? String(Number(t.slice(0, 2))) : `${Number(t.slice(0, 2))}:${t.slice(3, 5)}`);   // '17:00' → '17'
export const shortSpan = (s: Span) => `${shortTime(s.start)}–${shortTime(s.end)}`;                                                                 // '17–22'
export const hoursText = (h: number) => `${num(h)} hour${h === 1 ? '' : 's'}`;
export const weekday = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });          // 'Friday'
export const firstName = (fullName: string) => fullName.split(' ')[0];
// the three answers to "what happens to the missing hours", as the worker reads them and as the manager reads them
export const MISSING_CHOICES: { value: Missing; label: string }[] = [
  { value: 'unpaid', label: 'Don’t pay me for them (most people choose this)' },
  { value: 'holiday', label: 'Take them from my holiday days' },
  { value: 'makeup', label: 'I’ll work them another day this month' },
];
export const choiceText = (missing: Missing, h: number) =>
  ({ unpaid: `don’t pay the missing ${hoursText(h)}`, holiday: `take the missing ${hoursText(h)} from holiday days`, makeup: `work the missing ${hoursText(h)} another day this month` })[missing];
export const owesText = (name: string, h: number) => `${name} still owes ${hoursText(h)} this month — pick a day.`;

// ---------- the split itself (no database) ----------
// The part the worker keeps and the part that remains; hours are counted after unpaid breaks (Art. 122(1)).
export function splitOf(r: LeaveAsk, breaks: BreakRule) {
  const at = hm(r.at_time), start = hm(r.old_start), end = hm(r.old_end);
  const keep: Span = r.mode === 'leave' ? { start, end: at } : { start: at, end };
  const rest: Span = r.mode === 'leave' ? { start: at, end } : { start, end: at };
  const worked = (s: Span) => (mins(s.end) - mins(s.start) - breakMinutes(breaks, s.start, s.end)) / 60;
  const before = worked({ start, end }), after = worked(keep);
  return { keep, rest, before, after, missing: before - after, restHours: (mins(rest.end) - mins(rest.start)) / 60 };
}

// What the worker reads before sending.
export function workerSummary(r: LeaveAsk & { day: string }, breaks: BreakRule) {
  const s = splitOf(r, breaks);
  return `You’ll work ${s.keep.start}–${s.keep.end} on ${weekday(r.day)}, ${hoursText(s.after)} instead of ${num(s.before)}. `
    + `The ${r.mode === 'leave' ? 'last' : 'first'} ${hoursText(s.restHours)} need${s.restHours === 1 ? 's' : ''} someone else — your manager will arrange it. You don’t need to find anyone.`;
}

// Hours of a station's day that nobody (or too few people) covers. `rows` = that station's shift rows of the day;
// a row without a worker does not count as somebody. Two rows 10–17 and 17–22 leave nothing uncovered; 10–17 alone
// leaves 17–22.
export function uncovered(rows: { start_time: string; end_time: string; worker_id: string | null }[], required: Span, need = 1): (Span & { have: number })[] {
  const from = mins(required.start), to = mins(required.end);
  const cuts = [...new Set([from, to, ...rows.flatMap((r) => [mins(r.start_time), mins(r.end_time)]).filter((m) => m > from && m < to)])].sort((a, b) => a - b);
  const out: (Span & { have: number })[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const have = rows.filter((r) => r.worker_id !== null && mins(r.start_time) <= cuts[i] && mins(r.end_time) >= cuts[i + 1]).length;
    if (have >= need) continue;
    const last = out[out.length - 1];
    if (last && last.end === clock(cuts[i]) && last.have === have) last.end = clock(cuts[i + 1]);
    else out.push({ start: clock(cuts[i]), end: clock(cuts[i + 1]), have });
  }
  return out;
}
export const uncoveredLabel = (u: Span & { have: number }, need = 1) => `${shortSpan(u)} ${u.have === 0 ? 'nobody yet' : `${u.have} of ${need}`}`;

// What the remaining hours pay.
// Art. 144(1): work on a rest day that was not in the announced schedule is paid at least double.
// Art. 115(2): a schedule, or a change to it, announced at least 7 days ahead is ordinary planned work at 1×.
// VERIFY: a week that has not been sent to workers yet is still being planned, so hours added to it are planned work too.
export function takeoverRate(today: string, day: string, published: boolean): 1 | 2 {
  const daysAhead = Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
  return published && daysAhead < 7 ? 2 : 1;
}

// ---------- the manager's side ----------
type ShiftInfo = { id: string; station_id: string; station_code: string; station: string; day: string; start_time: string; end_time: string; rate: number; kind: string; worker_id: string | null };
const shiftInfo = async (q: Query, id: string) => (await q<ShiftInfo>(
  `select sh.id, sh.station_id, st.code as station_code, st.name as station, sh.day::text as day, sh.start_time::text as start_time, sh.end_time::text as end_time,
          sh.rate::float as rate, sh.kind, sh.worker_id from shifts sh join stations st on st.id = sh.station_id where sh.id = $1`, [id]))[0];
const unchanged = (r: LeaveRow, sh: ShiftInfo | undefined): sh is ShiftInfo => !!sh && sh.kind === 'planned' && sh.worker_id === r.worker_id && hm(sh.start_time) === hm(r.old_start) && hm(sh.end_time) === hm(r.old_end);
const isPublished = async (q: Query, branchId: string, day: string) =>
  !!(await q('select published_at from schedule_weeks where branch_id = $1 and week_start = $2', [branchId, mondayOf(day)]))[0]?.published_at;
// "The station can run with one person less": somebody else works at that station for all of the remaining hours.
const staffedWithout = async (q: Query, sh: ShiftInfo, rest: Span) => (await q(
  `select 1 from shifts where station_id = $1 and day = $2 and id <> $3 and worker_id is not null and kind in ('planned', 'cover', 'lent')
   and start_time <= $4::time and end_time >= $5::time limit 1`, [sh.station_id, sh.day, sh.id, rest.start, rest.end])).length > 0;

export type LeaveCard = {
  request: LeaveRow; station: string; stale: boolean; split: ReturnType<typeof splitOf>; rate: 1 | 2;
  chosen: Candidate | null; others: Candidate[]; canRunShort: boolean;
};

// Every request of the branch that waits for an answer, each with a suggestion for the remaining hours.
// `picks` = request id → the worker the manager chose instead of the first suggestion ("change").
export async function waitingCards(q: Query, branch: { id: string; break_rule: BreakRule }, today: string, picks: Record<string, string> = {}): Promise<LeaveCard[]> {
  const requests = await q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where branch_id = $1 and status = 'waiting' and day >= $2 order by day, created_at`, [branch.id, today]);
  const cards: LeaveCard[] = [];
  for (const r of requests) {
    const sh = await shiftInfo(q, r.shift_id), split = splitOf(r, branch.break_rule);
    const rate = takeoverRate(today, r.day, await isPublished(q, branch.id, r.day));
    if (!unchanged(r, sh)) { cards.push({ request: r, station: '', stale: true, split, rate, chosen: null, others: [], canRunShort: false }); continue; }
    // who may be asked for the remaining hours: own branch only, each checked against the working-time limits on
    // every 7-day window around the day (R1–R8: Art. 114, 115, 122) with these hours added
    const able = (await rankFor(q, { branch_id: r.branch_id, station_id: sh.station_id, station_code: sh.station_code, station: sh.station, day: r.day,
      start_time: split.rest.start, end_time: split.rest.end, rate: HOLIDAYS.has(r.day) ? 2 : 1, break_minutes: breakMinutes(branch.break_rule, split.rest.start, split.rest.end),
      sick_worker: r.worker_id, open_shift_id: null, pay_rate: rate })).filter((c) => !c.away && c.problems.length === 0);
    const chosen = able.find((c) => c.id === picks[r.id]) ?? able[0] ?? null;
    cards.push({ request: r, station: sh.station, stale: false, split, rate, chosen, others: able.filter((c) => c.id !== chosen?.id), canRunShort: await staffedWithout(q, sh, split.rest) });
  }
  return cards;
}

export type LeaveResult = { ok: boolean; msg: string };
const tell = (q: Query, workerId: string, title: string, body: string, sms = true) => q('select notify(null, $1, $2, $3, $4, $5, false)', [workerId, title, body, '/requests#leave', sms]);

// Yes. `takerId` = who is asked to take over the remaining hours, or null for "nobody takes over".
export async function approveLeave(q: Query, actor: Actor, requestId: string, takerId: string | null): Promise<LeaveResult> {
  const [r] = await q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where id = $1 and status = 'waiting'`, [requestId]);
  if (!r) return { ok: false, msg: 'This request is no longer waiting for an answer.' };
  const sh = await shiftInfo(q, r.shift_id);
  if (!unchanged(r, sh)) return { ok: false, msg: `The shift has changed since ${r.worker_name} asked. Say no and ask them to send it again.` };
  const { today } = await getClock(q);
  if (r.day < today) return { ok: false, msg: 'This shift is in the past.' };
  const [branch] = await q<{ letter: string; break_rule: BreakRule }>('select letter, break_rule from branches where id = $1', [r.branch_id]);
  const split = splitOf(r, branch.break_rule), at = hm(r.at_time), h = split.missing;
  const payRate = takeoverRate(today, r.day, await isPublished(q, r.branch_id, r.day));
  if (!takerId && !(await staffedWithout(q, sh, split.rest))) {
    return { ok: false, msg: 'The station cannot run with one person less at that time. Choose someone to take over, or say no.' };
  }

  // 1. the worker's own shift becomes shorter (the worker asked for it: the reason and the agreement Art. 115(2) wants)
  await q('update shifts set start_time = $2, end_time = $3, break_minutes = $4, note = $5 where id = $1',
    [sh.id, split.keep.start, split.keep.end, breakMinutes(branch.break_rule, split.keep.start, split.keep.end), `${r.mode === 'leave' ? 'Leaves early' : 'Comes late'} at ${at} (asked)`]);
  let takerName = '';
  if (takerId) {
    // 2. the remaining hours: a second row on the same station and day, with times that do not overlap the first
    const [open] = await q<{ id: string }>(`insert into shifts (station_id, worker_id, day, start_time, end_time, rate, break_minutes, note)
                                           values ($1, null, $2, $3, $4, $5, $6, $7) returning id`,
      [sh.station_id, r.day, split.rest.start, split.rest.end, HOLIDAYS.has(r.day) ? 2 : 1, breakMinutes(branch.break_rule, split.rest.start, split.rest.end),
       `Remaining hours · ${r.worker_name} ${r.mode === 'leave' ? 'leaves early' : 'comes late'}`]);
    const [cover] = await q<{ id: string }>('insert into covers (open_shift_id, sick_shift_id, branch_id, opened_at, pay_rate) values ($1, $2, $3, app_now(), $4) returning id',
      [open.id, sh.id, r.branch_id, payRate]);
    await q(`update leave_requests set status = 'approved', takeover = 'worker', takeover_shift_id = $2, missing_hours = $3, pay_rate = $4, answered_at = app_now(), answered_by = $5 where id = $1`,
      [r.id, open.id, h, payRate, actor.userId]);
    await q('select log_cover($1, $2, false)', [cover.id, `${r.worker_name} ${r.mode === 'leave' ? `leaves at ${at}` : `starts at ${at}`} (asked, approved). ${split.rest.start}–${split.rest.end} needs someone.`]);
    // 3. the person who takes over gets an offer for those hours, checked once more before it is sent
    const sent = await sendOffer(q, cover.id, takerId, actor);
    if (!sent.startsWith('Offer sent')) throw new Error(sent);   // nothing is saved: the manager chooses again
    takerName = firstName((await q('select full_name from v_workers where id = $1', [takerId]))[0].full_name);
  } else {
    await q(`update leave_requests set status = 'approved', takeover = 'none', missing_hours = $2, answered_at = app_now(), answered_by = $3 where id = $1`, [r.id, h, actor.userId]);
  }

  const what = r.mode === 'leave' ? `leave at ${at}` : `start at ${at}`;
  await tell(q, r.worker_id, `Yes — you can ${what} on ${dayMonth(r.day)}`,
    `${takerName ? `${takerName} is asked to take over the rest.` : 'Nobody needs to take over.'} ${{ unpaid: `The missing ${hoursText(h)} are not paid.`,
      holiday: `The missing ${hoursText(h)} come from your holiday days.`, makeup: `You will work the missing ${hoursText(h)} another day this month.` }[r.missing]}`);
  if (r.missing === 'makeup') {   // both are reminded; the manager's reminder opens the form that adds the extra shift
    await tell(q, r.worker_id, owesText(r.worker_name, h), 'Your manager will pick a day with you.', false);
    for (const m of await q('select managers_of($1) as id', [r.branch_id])) {
      await q('select notify($1, null, $2, $3, $4, false, false)', [m.id, owesText(r.worker_name, h), 'Open this message to add the extra shift.',
        `/schedule?branch=${branch.letter}&week=${mondayOf(r.day)}&owes=${r.id}`]);
    }
  }
  const change = r.mode === 'leave' ? `leaves at ${at}` : `starts at ${at}`;
  return { ok: true, msg: takerName
    ? `Done. ${r.worker_name} ${change}, ${takerName} ${r.mode === 'leave' ? 'takes over' : 'covers until then'}. Both have been told.`
    : `Done. ${r.worker_name} ${change}, nobody takes over. ${r.worker_name} has been told.` };
}

// No, with a short comment for the worker.
export async function refuseLeave(q: Query, actor: Actor, requestId: string, comment: string): Promise<LeaveResult> {
  const [r] = await q<LeaveRow>(`update leave_requests set status = 'refused', comment = $2, answered_at = app_now(), answered_by = $3
                                 where id = $1 and status = 'waiting' returning ${LEAVE_COLUMNS}`, [requestId, comment.trim().slice(0, 200) || null, actor.userId]);
  if (!r) return { ok: false, msg: 'This request is no longer waiting for an answer.' };
  await tell(q, r.worker_id, `No — please work your whole shift on ${dayMonth(r.day)}`, r.comment ?? 'Ask your manager if you want to know why.');
  return { ok: true, msg: `${r.worker_name} has been told: no.` };
}

// "I'll work them another day this month": the manager adds the extra shift from the reminder.
export async function addMakeup(q: Query, requestId: string, day: string, start: string): Promise<LeaveResult> {
  const [r] = await q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where id = $1 and status = 'approved' and missing = 'makeup' and makeup_shift_id is null`, [requestId]);
  if (!r || !r.missing_hours) return { ok: false, msg: 'These hours are already planned, or the request is gone.' };
  const { today } = await getClock(q);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(start)) return { ok: false, msg: 'Choose a day and a start time.' };
  if (day < today) return { ok: false, msg: 'Choose a day that is still ahead.' };
  if (day.slice(0, 7) !== r.day.slice(0, 7)) return { ok: false, msg: `Choose a day in the same month as ${dayMonth(r.day)}.` };
  const [w] = await q<{ station_id: string | null; branch_id: string }>('select station_id, branch_id from workers where id = $1', [r.worker_id]);
  const stationId = w?.station_id ?? (await shiftInfo(q, r.shift_id))?.station_id;
  const [branch] = await q<{ break_rule: BreakRule }>('select break_rule from branches where id = $1', [r.branch_id]);
  // long enough to WORK the missing hours: an unpaid break, if this length needs one, comes on top
  let end = mins(start) + r.missing_hours * 60;
  end += breakMinutes(branch.break_rule, start, clock(Math.min(end, 1439)));
  if (end > 1439) return { ok: false, msg: 'That start is too late in the day for these hours. Choose an earlier time.' };
  const span: Span = { start, end: clock(end) };
  const around = await q<WorkShift>(`select id, worker_id, day, start_time, end_time, kind, rate, station_id, break_minutes from v_shifts
                                    where worker_id = $1 and day between $2 and $3`, [r.worker_id, addDays(day, -7), addDays(day, 7)]);
  if (around.some((s) => s.day === day)) return { ok: false, msg: `${r.worker_name} already has something on ${dayLabel(day)}. Choose another day.` };
  const rate = HOLIDAYS.has(day) ? 2 : 1, breaks = breakMinutes(branch.break_rule, span.start, span.end);
  // the extra shift must fit the working-time limits like any other (R1–R8 on every 7-day window: Art. 114, 115, 122)
  const extra: WorkShift = { id: 'extra', worker_id: r.worker_id, day, start_time: span.start, end_time: span.end, kind: 'planned', rate, station_id: stationId, break_minutes: breaks };
  const wrong = checkWorker([...around, extra], { from: addDays(day, -6), to: addDays(day, 6) }).filter((v) => v.level === 'error');
  if (wrong.length) return { ok: false, msg: `Not added. ${wrong.map((v) => oneLine(v)).join(' ')}` };
  const note = `Makes up ${hoursText(r.missing_hours)} from ${dayMonth(r.day)}`;
  // a shift removed earlier on that station and day comes back instead of a second row
  const [made] = (await q<{ id: string }>(`update shifts set kind = 'planned', start_time = $4, end_time = $5, rate = $6, break_minutes = $7, note = $8
                                          where station_id = $1 and day = $2 and worker_id = $3 and kind = 'cancelled' returning id`, [stationId, day, r.worker_id, span.start, span.end, rate, breaks, note]))
    .concat(await q<{ id: string }>(`insert into shifts (station_id, worker_id, day, start_time, end_time, rate, break_minutes, note)
                                    select $1::uuid, $3::uuid, $2::date, $4::time, $5::time, $6::numeric, $7::smallint, $8::text
                                    where not exists (select 1 from shifts where station_id = $1::uuid and day = $2::date and worker_id = $3::uuid) returning id`,
      [stationId, day, r.worker_id, span.start, span.end, rate, breaks, note]));
  await q('update leave_requests set makeup_shift_id = $2 where id = $1', [r.id, made.id]);
  await tell(q, r.worker_id, `Extra shift on ${dayMonth(day)}, ${span.start}–${span.end}`, `These are the ${hoursText(r.missing_hours)} you owed from ${dayMonth(r.day)}.`);
  return { ok: true, msg: `${r.worker_name} works the ${hoursText(r.missing_hours)} back on ${dayLabel(day)}, ${span.start}–${span.end}. It follows all rules.` };
}

// ---------- what the screens need ----------
// The approved splits of some days (for the schedule grid and the worker's week).
export async function approvedLeaves(q: Query, where: { branchId?: string; from: string; to: string }): Promise<LeaveRow[]> {
  return q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where status = 'approved' and day between $1 and $2 and ($3::uuid is null or branch_id = $3) order by day`,
    [where.from, where.to, where.branchId ?? null]);
}
