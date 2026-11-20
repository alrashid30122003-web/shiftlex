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
