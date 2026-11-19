// Work patterns: turn "who follows which pattern" into the shifts of one week.
// A pattern is a cycle of 1–6 weeks drawn by the restaurant; each day is rest or a shift with its own times.
// A worker follows one pattern starting in a chosen week of the cycle, so a pair is the same pattern with one person
// in week 1 and the other in week 2 (4/3 rotation, long / short weeks, a 2-week kitchen cycle, a weekend part-timer…).
// Pure TypeScript, tested in rotation.test.ts. The rules engine checks whatever comes out.
import { HOLIDAYS, addDays, isoDow, isoWeek, weekDays } from './dates';
import { checkWorker, hours, type Violation, type WorkShift } from './rules/rules';

export type PatternDay = { start: string; end: string } | null;
export type Pattern = { id: string; name: string; weeks: number; days: PatternDay[]; anchor: string };
export type PatternWorker = { id: string; station_id: string | null; pattern_id: string | null; pattern_week: number };
export type BreakRule = { over: number; minutes: number }[] | null;   // e.g. [{over: 5, minutes: 60}, {over: 10, minutes: 120}]
// the unpaid-break choices offered on the Patterns page
export const BREAK_RULES: Record<string, { label: string; rule: BreakRule }> = {
  none: { label: 'No unpaid breaks (the whole shift is working time)', rule: null },
  standard: { label: '1 h unpaid over 5 h, 2 h over 10 h', rule: [{ over: 5, minutes: 60 }, { over: 10, minutes: 120 }] },
  half: { label: '30 min unpaid over 5 h', rule: [{ over: 5, minutes: 30 }] },
};
export type NewShift = { station_id: string; worker_id: string; day: string; start_time: string; end_time: string; rate: number; break_minutes: number };

const DAY_MS = 86400000;
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const weekdayName = (i: number) => WD[i];

// Which week of the cycle (0-based) a date falls in, for someone who starts in week `startWeek` (1-based) at the anchor.
export function cycleWeek(p: Pick<Pattern, 'weeks' | 'anchor'>, startWeek: number, day: string) {
  const monday = addDays(day, 1 - isoDow(day));
  const weeksSince = Math.round((Date.parse(monday) - Date.parse(p.anchor)) / (7 * DAY_MS));
  return (((weeksSince + startWeek - 1) % p.weeks) + p.weeks) % p.weeks;
}
// The pattern's entry for a date: null = rest day.
export function patternDay(p: Pattern, startWeek: number, day: string): PatternDay {
  return p.days[cycleWeek(p, startWeek, day) * 7 + isoDow(day) - 1] ?? null;
}

// For a 2-week pattern with one fuller week (long / short weeks, 4 days then 3): do this person's long weeks fall on
// even or odd calendar weeks? Worked out from the week of `today`, with the week numbers people see in a calendar
// (ISO). It holds for the current year; in a year with 53 weeks (2026) it flips in January, and the label follows.
export function longWeekParity(p: Pick<Pattern, 'weeks' | 'anchor' | 'days'>, startWeek: number, today: string): 'even' | 'odd' | null {
  if (p.weeks !== 2) return null;
  const load = (w: number) => p.days.slice(w * 7, w * 7 + 7).reduce((h, d) => h + (d ? grossHours(d.start, d.end) : 0), 0);
  if (load(0) === load(1)) return null;
  const long = load(0) > load(1) ? 0 : 1;
  const thisWeekIsLong = cycleWeek(p, startWeek, today) === long;
  return thisWeekIsLong === (isoWeek(today) % 2 === 0) ? 'even' : 'odd';
}
// What kind of week of their pattern a person has in the week of `day`, in words a manager uses: "long week" or
// "short week" for a 2-week pattern with one fuller week, "week 2 of 3" for other cycles, nothing for a pattern that is
// the same every week.
export function weekName(p: Pick<Pattern, 'weeks' | 'anchor' | 'days'> | undefined, startWeek: number, day: string): string | null {
  if (!p || p.weeks === 1) return null;
  const load = (w: number) => p.days.slice(w * 7, w * 7 + 7).reduce((h, d) => h + (d ? grossHours(d.start, d.end) : 0), 0);
  const now = cycleWeek(p, startWeek, day);
  if (p.weeks === 2 && load(0) !== load(1)) return load(now) > load(1 - now) ? 'long week' : 'short week';
  return `week ${now + 1} of ${p.weeks}`;
}
// How a worker's place in the cycle is said on the Staff page.
export function startWeekLabel(p: Pick<Pattern, 'weeks' | 'anchor' | 'days'> | undefined, startWeek: number, today: string) {
  const parity = p ? longWeekParity(p, startWeek, today) : null;
  return parity ? `long week in ${parity} weeks` : p?.weeks === 1 ? 'the same every week' : `starts week ${startWeek}`;
}

// Gross length in hours of a start–end (end at or before start = the next day).
export function grossHours(start: string, end: string) {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return (((m(end) - m(start) + 1440) % 1440) || 1440) / 60;
}
// Unpaid break for a shift of this length: the largest step it is longer than.
export function breakMinutes(rule: BreakRule, start: string, end: string) {
  const h = grossHours(start, end);
  return (rule ?? []).filter((r) => h > r.over).reduce((m, r) => Math.max(m, r.minutes), 0);
}

// All shifts of the week starting on `monday`. Workers without a station or pattern (reserves) get none.
// Public holidays: no shift when the branch is closed, otherwise paid 2× (Art. 144(2)).
export function generateWeek(workers: PatternWorker[], patterns: Pattern[], monday: string,
  opts: { breaks: BreakRule; closedOnHolidays: boolean }): NewShift[] {
  return workers.flatMap((w) => {
    const p = patterns.find((x) => x.id === w.pattern_id);
    if (!p || !w.station_id) return [];
    return weekDays(monday).flatMap((day) => {
      const d = patternDay(p, w.pattern_week, day);
      if (!d || (HOLIDAYS.has(day) && opts.closedOnHolidays)) return [];
      return [{ station_id: w.station_id!, worker_id: w.id, day, start_time: d.start, end_time: d.end,
        rate: HOLIDAYS.has(day) ? 2.0 : 1.0, break_minutes: breakMinutes(opts.breaks, d.start, d.end) }];
    });
  });
}

// What one person following this pattern gets: hours per week of the cycle, the average, and the Labour Code check
// over several full cycles (so every rolling 7-day window is seen). Public holidays are left out of the check.
export function patternReport(p: Pattern, breaks: BreakRule) {
  const cycles = Math.max(2, Math.ceil(4 / p.weeks));
  const shifts: WorkShift[] = [];
  for (let i = 0; i < p.weeks * 7 * cycles; i++) {
    const day = addDays(p.anchor, i), d = p.days[i % (p.weeks * 7)];
    if (d) shifts.push({ id: String(i), worker_id: 'w', day, start_time: d.start, end_time: d.end, kind: 'planned', rate: HOLIDAYS.has(day) ? 2 : 1, break_minutes: breakMinutes(breaks, d.start, d.end) });
  }
  const perWeek = Array.from({ length: p.weeks }, (_, k) => shifts.filter((s) => {
    const i = Math.round((Date.parse(s.day) - Date.parse(p.anchor)) / DAY_MS);
    return Math.floor(i / 7) % p.weeks === k;
  }).reduce((h, s) => h + hours(s), 0) / cycles);
  const problems: Violation[] = [];
  for (const v of checkWorker(shifts)) if (!problems.some((x) => x.rule === v.rule)) problems.push(v);
  return { perWeek, average: perWeek.reduce((a, b) => a + b, 0) / p.weeks, problems };
}

// Do the people on one station cover every day of the cycle? Returns the weekday names nobody works, per cycle week.
export function coverage(p: Pattern, startWeeks: number[]) {
  return Array.from({ length: p.weeks }, (_, k) => WD.filter((_, d) => !startWeeks.some((s) => p.days[(((k + s - 1) % p.weeks) * 7) + d])));
}
