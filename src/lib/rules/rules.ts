// The Labour Code rules engine. Pure TypeScript: shifts in → list of broken rules out. No database, no screen,
// so every rule can be tested on its own (rules.test.ts). Articles verified on the law text 28 Oct 2026.
// Rolling rules (R2, R3, R5, R7) check EVERY 7-day window, not the calendar week.
import { HOLIDAYS, addDays, dayLabel, isoDow } from '../dates';

export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'R11' | 'R12';
// break_minutes = unpaid break inside the shift: it is not working time (Art. 122(1)), so hours count without it
export type WorkShift = { id: string; worker_id: string | null; day: string; start_time: string; end_time: string; kind: string; rate: number; station_id?: string; break_minutes?: number };
export type Violation = { rule: RuleId; article: string; level: 'error' | 'warning'; worker_id: string | null; days: string[]; message: string };

// The official consolidated text of the Labour Code, and the day the articles below were last checked against it.
// Shown on the Rules page; every "Labour Code Art. …" on the site links to this text.
export const LAW_URL = 'https://e-seimas.lrs.lt/portal/legalAct/lt/TAD/10c6bfd07bd511e6a0f68fd135e6f40c';
// VERIFY: 28 Oct 2026 is when the articles of R1–R8 and R10–R12 were checked. The texts added on 25 Nov 2026 (R9,
// "the worker must agree" in R10, the 2 working days in R12) still need a look at the official text; then change the date.
export const LAW_CHECKED_ON = '2026-10-28';

// The rules table (same as in the thesis). Limits are in hours. checked: false = shown on the Rules page, not checked yet.
export const RULES: Record<RuleId, { title: string; article: string; limit?: number; checked?: false }> = {
  R1: { title: 'Max shift length', article: 'Art. 114(2)', limit: 12 },
  R2: { title: 'Max planned hours in any 7 days', article: 'Art. 115(3)', limit: 52 },
  R3: { title: 'Absolute max in any 7 days incl. overtime', article: 'Art. 114(2)', limit: 60 },
  R4: { title: 'Average week over the accounting period', article: 'Art. 114(1), 119(3)', limit: 48 },
  R5: { title: 'Max working days in any 7 days', article: 'Art. 114(4)', limit: 6 },
  R6: { title: 'Daily rest between shifts', article: 'Art. 122(2)', limit: 11 },
  R7: { title: 'Uninterrupted weekly rest in any 7 days', article: 'Art. 122(2)', limit: 35 },
  // Art. 115(4): "Draudžiama skirti darbuotoją dirbti dvi pamainas iš eilės" (two shifts IN A ROW), read again 29 Nov 2026.
  // The engine meets it in two places: two shifts that overlap are R8, two shifts back to back fail the 11 h rest of R6.
  R8: { title: 'No two shifts in a row', article: 'Art. 115(4)' },
  // VERIFY: 8 h in any 7 days, 12 h with the worker's written agreement, 180 h a year (Art. 119). Not checked by the engine:
  // overtime only shows against the working-time norm of the whole accounting period.
  R9: { title: 'Overtime: ≤ 8 h in 7 days (12 h with written agreement), ≤ 180 h a year', article: 'Art. 119', checked: false },
  R10: { title: 'Pay ≥ 2× on a public holiday or unscheduled rest day', article: 'Art. 144(1–2)' },
  R11: { title: 'Pay ≥ 1.5× for night work (22:00–06:00)', article: 'Art. 117, 144(3–4)' },
  R12: { title: 'Schedule 7 days ahead; changes with a reason and 2 working days’ notice', article: 'Art. 115(2)' },
};

const DAY = 1440; // minutes
const working = (s: WorkShift) => s.kind !== 'sick' && s.kind !== 'leave' && s.kind !== 'cancelled' && s.worker_id !== null;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const dayStart = (day: string) => Date.parse(day + 'T00:00:00Z') / 60000;
// A shift as [start, end) in minutes; an end at or before the start means it finishes the next day.
type Times = Pick<WorkShift, 'day' | 'start_time' | 'end_time' | 'break_minutes'>;
function span(s: Times) {
  const start = dayStart(s.day) + minutes(s.start_time);
  const length = (minutes(s.end_time) - minutes(s.start_time) + DAY) % DAY || DAY;
  return { start, end: start + length };
}
// Hours worked in a shift: from start to end, minus the unpaid break (also used by the month-end timesheet).
// Rest between shifts (R6, R7) uses start and end themselves.
export const hours = (s: Times) => { const { start, end } = span(s); return (end - start - (s.break_minutes ?? 0)) / 60; };
// Minutes of a shift between 22:00 and 06:00 (night work, Art. 117).
export const nightMinutes = (s: Times) => {
  const { start, end } = span(s);
  let total = 0;
  for (let k = dayStart(s.day) - DAY; k <= dayStart(s.day) + DAY; k += DAY) { // nights 22:00–06:00 around the shift
    total += Math.max(0, Math.min(end, k + 30 * 60) - Math.max(start, k + 22 * 60));
  }
  return total;
};
const v = (rule: RuleId, worker_id: string | null, days: string[], message: string, level: 'error' | 'warning' = 'error'): Violation =>
  ({ rule, article: RULES[rule].article, level, worker_id, days, message: `${message} (${RULES[rule].article})` });
const fmt = (n: number) => Number.isInteger(n) ? String(n) : n.toFixed(1);

// All rules for ONE worker's shifts. Only problems touching a day in `range` are returned (the shown week);
// load a week more on each side so windows that cross into the next week are checked too.
export function checkWorker(shifts: WorkShift[], range?: { from: string; to: string }): Violation[] {
  const mine = shifts.filter(working).sort((a, b) => span(a).start - span(b).start);
  if (mine.length === 0) return [];
  const worker = mine[0].worker_id;
  const out: Violation[] = [];

  for (const s of mine) {
    // R1: one shift at most 12 h
    if (hours(s) > 12) out.push(v('R1', worker, [s.day], `${fmt(hours(s))} h shift, limit 12 h`));
    // R10: public holiday, or work on a rest day the worker was not scheduled for (cover / lent), paid at least 2×
    if (HOLIDAYS.has(s.day) && s.rate < 2) out.push(v('R10', worker, [s.day], `public holiday paid ${s.rate}×, must be at least 2×`));
    else if ((s.kind === 'cover' || s.kind === 'lent') && s.rate < 2) out.push(v('R10', worker, [s.day], `extra shift on a rest day paid ${s.rate}×, must be at least 2×`));
    // R11: night hours are paid at least 1.5×. A warning, not an error: the night hours are listed apart in the
    // month-end timesheet so payroll pays them. VERIFY: the extra pay is for the night hours only, not the whole shift.
    if (nightMinutes(s) > 0 && s.rate < 1.5) out.push(v('R11', worker, [s.day], `${fmt(nightMinutes(s) / 60)} night hour(s) — pay them at least 1.5× (listed in the timesheet)`, 'warning'));
  }

  // R8 no two shifts at the same time (they overlap) and R6 daily rest ≥ 11 h. Two shifts back to back (the second starts
  // when the first ends) have 0 h of rest between them, so they are an R6 problem, not R8 (changed 25 Nov 2026).
  for (let i = 1; i < mine.length; i++) {
    const rest = (span(mine[i]).start - span(mine[i - 1]).end) / 60;
    const days = [mine[i - 1].day, mine[i].day];
    if (rest < 0) out.push(v('R8', worker, days, `shifts overlap — already working on ${dayLabel(mine[i].day)}`));
    else if (rest < 11) out.push(v('R6', worker, days, `only ${fmt(rest)} h rest between shifts, at least 11 h`));
  }

  // Rolling 7-day windows: every window that starts within 6 days before the first shift up to the last shift.
  // For each rule only the worst window is reported, so one problem gives one message.
  const first = mine[0].day, last = mine[mine.length - 1].day;
  // R7 looks at whole rest periods between shifts (before the first and after the last shift: unknown, so unlimited).
  // VERIFY: Art. 122(2) read as "every 7 days contain or overlap one uninterrupted rest of ≥ 35 h"; cutting rests at the
  // window edge would flag even an ordinary Mon–Fri week.
  const rests = mine.map((s, i) => ({ from: i === 0 ? -Infinity : span(mine[i - 1]).end, to: span(s).start }))
    .concat({ from: span(mine[mine.length - 1]).end, to: Infinity });
  const worst: Partial<Record<'R2' | 'R3' | 'R5' | 'R7', { value: number; days: string[] }>> = {};
  const keep = (rule: 'R2' | 'R3' | 'R5' | 'R7', value: number, days: string[], worse: (a: number, b: number) => boolean) => {
    if (!worst[rule] || worse(value, worst[rule]!.value)) worst[rule] = { value, days };
  };
  for (let d = addDays(first, -6); d <= last; d = addDays(d, 1)) {
    const end = addDays(d, 6);
    const inWindow = mine.filter((s) => s.day >= d && s.day <= end);
    if (inWindow.length === 0) continue;
    const window = [d, end];
    const planned = inWindow.filter((s) => s.kind === 'planned').reduce((h, s) => h + hours(s), 0);
    const all = inWindow.reduce((h, s) => h + hours(s), 0);
    const workDays = new Set(inWindow.map((s) => s.day)).size;
    if (planned > 52) keep('R2', planned, window, (a, b) => a > b);       // R2: planned hours ≤ 52
    if (all > 60) keep('R3', all, window, (a, b) => a > b);               // R3: everything incl. overtime ≤ 60
    if (workDays > 6) keep('R5', workDays, window, (a, b) => a > b);       // R5: at most 6 working days
    // R7: some uninterrupted rest of ≥ 35 h must fall in (or overlap) the window
    const w0 = dayStart(d), w1 = w0 + 7 * DAY;
    const longest = Math.max(...rests.filter((r) => r.from < w1 && r.to > w0).map((r) => r.to - r.from)) / 60;
    if (longest < 35) keep('R7', longest, window, (a, b) => a < b);
  }
  const span7 = (days: string[]) => `${dayLabel(days[0])} – ${dayLabel(days[1])}`;
  if (worst.R2) out.push(v('R2', worker, worst.R2.days, `${fmt(worst.R2.value)} h planned in 7 days (${span7(worst.R2.days)}), limit 52 h`));
  if (worst.R3) out.push(v('R3', worker, worst.R3.days, `${fmt(worst.R3.value)} h in 7 days incl. overtime (${span7(worst.R3.days)}), limit 60 h`));
  if (worst.R5) out.push(v('R5', worker, worst.R5.days, `${worst.R5.value} working days in 7 (${span7(worst.R5.days)}), limit 6`));
  if (worst.R7) out.push(v('R7', worker, worst.R7.days, `longest rest only ${fmt(worst.R7.value)} h in 7 days (${span7(worst.R7.days)}), at least 35 h`));

  if (!range) return out;
  // keep a problem when its days (a shift, a pair of shifts or a 7-day window) overlap the range
  return out.filter((x) => x.days[0] <= range.to && x.days[x.days.length - 1] >= range.from);
}

// Every worker in a list of shifts (e.g. a whole branch).
export function checkAll(shifts: WorkShift[], range?: { from: string; to: string }): Violation[] {
  const byWorker = new Map<string, WorkShift[]>();
  for (const s of shifts) if (s.worker_id) byWorker.set(s.worker_id, [...(byWorker.get(s.worker_id) ?? []), s]);
  return [...byWorker.values()].flatMap((list) => checkWorker(list, range));
}

// R4: average weekly hours over an accounting period (from–to, whole days) at most 48 h.
// VERIFY: the accounting period length is set by the employer (max 3 months); it is a setting, not fixed here.
export function checkAverage(shifts: WorkShift[], from: string, to: string): Violation[] {
  const inPeriod = shifts.filter((s) => working(s) && s.day >= from && s.day <= to);
  if (inPeriod.length === 0) return [];
  const weeks = (dayStart(to) - dayStart(from) + DAY) / (7 * DAY);
  const average = inPeriod.reduce((h, s) => h + hours(s), 0) / weeks;
  return average > 48 ? [v('R4', inPeriod[0].worker_id, [from, to], `average ${fmt(average)} h a week from ${from} to ${to}, limit 48 h`)] : [];
}

// R12 (publishing): the schedule must be announced at least 7 days before the week starts.
// Counted in calendar days in Lithuanian time: announced on Mon 19 Oct for Mon 26 Oct = 7 days.
export function checkPublish(publishedAt: Date, weekStart: string): Violation[] {
  const publishedDay = publishedAt.toLocaleDateString('en-CA', { timeZone: 'Europe/Vilnius' }); // 'YYYY-MM-DD'
  const daysAhead = (dayStart(weekStart) - dayStart(publishedDay)) / DAY;
  return daysAhead >= 7 ? [] : [v('R12', null, [weekStart], `announced ${Math.max(daysAhead, 0)} days ahead, at least 7`, 'warning')];
}

// Working days (Mon–Fri, not a public holiday) from `today` up to but not including `day`.
export function workingDaysBefore(today: string, day: string) {
  let n = 0;
  for (let d = today; d < day; d = addDays(d, 1)) if (isoDow(d) <= 5 && !HOLIDAYS.has(d)) n++;
  return n;
}

// R12 (changing a published schedule): needs a reason and, VERIFY, notice "no later than 2 working days before" the day.
// A shorter notice is a warning: allowed only with the worker's agreement, which the manager confirms by giving the reason.
export function checkChange(today: string, day: string, reason: string, published: boolean): Violation[] {
  if (!published) return [];
  const out: Violation[] = [];
  if (!reason.trim()) out.push(v('R12', null, [day], 'a published schedule changes only with a written reason'));
  const notice = workingDaysBefore(today, day);
  if (notice < 2) out.push(v('R12', null, [day], `only ${notice} working day(s) notice, at least 2 — needs the worker’s agreement`, 'warning'));
  return out;
}

// What happens if shift `shiftId` goes to worker `to`? Only the receiving worker can get new problems.
export function tryMove(shifts: WorkShift[], shiftId: string, to: string, range?: { from: string; to: string }): Violation[] {
  const moved = shifts.map((s) => (s.id === shiftId ? { ...s, worker_id: to } : s));
  return checkWorker(moved.filter((s) => s.worker_id === to), range).filter((x) => x.level === 'error');
}

// A swap that makes the move lawful: `to` takes shift `shiftId`, and gives one of their own shifts in the same
// station within 6 days back to the original worker. Both must pass. Earliest such shift (not in the past) wins.
export function suggestSwap(shifts: WorkShift[], shiftId: string, to: string, today: string): WorkShift | null {
  const shift = shifts.find((s) => s.id === shiftId);
  if (!shift?.worker_id) return null;
  const from = shift.worker_id;
  const options = shifts
    .filter((s) => s.worker_id === to && s.kind === 'planned' && s.day >= today && s.station_id === shift.station_id
      && Math.abs(dayStart(s.day) - dayStart(shift.day)) <= 6 * DAY)
    .sort((a, b) => a.day.localeCompare(b.day));
  for (const give of options) {
    const swapped = shifts.map((s) => (s.id === shiftId ? { ...s, worker_id: to } : s.id === give.id ? { ...s, worker_id: from } : s));
    const around = { from: addDays(shift.day, -6), to: addDays(shift.day, 6) };
    const ok = (w: string) => checkWorker(swapped.filter((s) => s.worker_id === w), around).every((x) => x.level !== 'error');
    if (ok(to) && ok(from)) return give;
  }
  return null;
}
