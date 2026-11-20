// The worker's own page (/me): small pieces of logic that are tested on their own.
import { addDays } from './dates';

type AnyShift = { day: string; start_time: string; end_time: string; kind: string };
export type NextShift<T> = { shift: T; when: 'now' | 'today' | 'tomorrow' | 'later' };

const hm = (t: string) => t.slice(0, 5);
const overnight = (s: AnyShift) => hm(s.end_time) <= hm(s.start_time);   // 22:00–06:00 ends the next morning

// The shift the worker should think about first: the one they are on right now, otherwise the next one that has not
// ended. Sick days, leave days and removed shifts are not work, so they are skipped.
// `today` = '2026-10-29', `now` = '08:00' (the site's clock, Vilnius time).
export function nextShift<T extends AnyShift>(shifts: T[], today: string, now: string): NextShift<T> | null {
  const work = shifts.filter((s) => s.kind !== 'sick' && s.kind !== 'leave' && s.kind !== 'cancelled')
    .sort((a, b) => a.day.localeCompare(b.day) || a.start_time.localeCompare(b.start_time));
  for (const s of work) {
    // a night shift that began yesterday and is still running
    if (s.day === addDays(today, -1) && overnight(s) && hm(s.end_time) > now) return { shift: s, when: 'now' };
    if (s.day === today && (overnight(s) || hm(s.end_time) > now)) return { shift: s, when: hm(s.start_time) <= now ? 'now' : 'today' };
    if (s.day > today) return { shift: s, when: s.day === addDays(today, 1) ? 'tomorrow' : 'later' };
  }
  return null;
}

// '28 Oct': the day a manager changed a shift, as written on the yellow label "Changed by Roberta on 28 Oct".
export const changedOn = (at: Date | string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Vilnius' });

// ---------- pay explained ----------
type PaidShift = AnyShift & { rate: number | string; break_minutes?: number };
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// paid hours of one shift: the time at work minus the unpaid break (a night shift ends the next morning)
export function paidHours(s: PaidShift) {
  const span = minutesOf(s.end_time) - minutesOf(s.start_time);
  return ((span > 0 ? span : span + 24 * 60) - (s.break_minutes ?? 0)) / 60;
}

// Why does this shift pay more? One of: the day is a public holiday, the worker agreed to work on a day off
// (an accepted offer, a lending, taken-over hours), or simply "the manager set it".
export type PayReason = { why: 'holiday'; holiday: string } | { why: 'dayOff' } | { why: 'other' } | null;
export function payReason(s: { rate: number | string; kind: string }, holiday: string | null, tookOver = false): PayReason {
  if (Number(s.rate) <= 1 || s.kind === 'sick' || s.kind === 'leave') return null;
  if (holiday) return { why: 'holiday', holiday };
  if (s.kind === 'cover' || s.kind === 'lent' || tookOver) return { why: 'dayOff' };
  return { why: 'other' };
}

// "November so far: 84 h, of which 12 h double pay": the worker's paid hours of the month up to and including today,
// and what is still planned after today. Sick and leave days are not hours worked.
export function monthSoFar(shifts: PaidShift[], month: string, today: string) {
  const mine = shifts.filter((s) => s.day.startsWith(month) && s.kind !== 'sick' && s.kind !== 'leave' && s.kind !== 'cancelled');
  const sum = (list: PaidShift[]) => list.reduce((h, s) => h + paidHours(s), 0);
  const done = mine.filter((s) => s.day <= today);
  return { hours: sum(done), double: sum(done.filter((s) => Number(s.rate) >= 2)), planned: sum(mine.filter((s) => s.day > today)) };
}

// ---------- holiday ----------
// Only the worker's working days count: how many of her planned days lie between the two dates (both included).
export const countWorkingDays = (workDays: string[], from: string, to: string) => (from && to && to >= from ? workDays.filter((d) => d >= from && d <= to).length : 0);

// Two or more people of one station on leave on the same day: the manager's schedule warns about it.
export type LeaveClash = { day: string; station: string; names: string[] };
export function leaveClashes(shifts: { day: string; kind: string; worker_id: string | null; worker: string | null }[],
                             workers: { id: string; station_id: string | null }[], stations: { id: string; name: string }[]): LeaveClash[] {
  const stationOf = new Map(workers.map((w) => [w.id, w.station_id]));
  const groups = new Map<string, string[]>();
  for (const s of shifts) {
    if (s.kind !== 'leave' || !s.worker_id) continue;
    const st = stationOf.get(s.worker_id);
    if (!st) continue;
    const key = `${s.day}|${st}`;
    groups.set(key, [...(groups.get(key) ?? []), s.worker ?? '?']);
  }
  return [...groups.entries()].filter(([, names]) => names.length >= 2).map(([key, names]) => {
    const [day, st] = key.split('|');
    return { day, station: stations.find((x) => x.id === st)?.name ?? '', names: names.sort() };
  }).sort((a, b) => a.day.localeCompare(b.day) || a.station.localeCompare(b.station));
}

// ---------- papers ----------
// How many days until a paper runs out (negative = already ran out); null when no date is known.
export const daysUntil = (expires: string | null, today: string) => (expires ? Math.round((Date.parse(expires) - Date.parse(today)) / 86400000) : null);
