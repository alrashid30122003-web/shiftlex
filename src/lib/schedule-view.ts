// Small pieces of the manager's Schedule page worked out without the page, so they can be tested: the coverage row
// under the days ("17/18"), which lending requests are still in progress, the short week names of the week list,
// and the menu at the top (which item a page belongs to).
import type { Session } from './session';
import type { ScheduleTexts } from './schedule-texts';

type CovShift = { id: string; day: string; station_id: string; worker_id: string | null; kind: string };

// People planned against people needed, per day. Each station counts at most as many people as it needs, so one
// station with too many cannot hide another with too few. A sick report or a day of leave is nobody at work; a shift
// that takes over the rest of somebody's day (leave early / come late) is the same place, not one more person.
// A day on which the restaurant is closed (public holiday) needs nobody.
export function coverage(stations: { id: string }[], shifts: CovShift[], days: string[],
  needOf: (stationId: string, day: string) => number, closed: (day: string) => boolean, takeovers: Set<string> = new Set()) {
  return days.map((day) => {
    if (closed(day)) return { day, filled: 0, needed: 0, closed: true, short: false };
    let filled = 0, needed = 0;
    for (const st of stations) {
      const need = needOf(st.id, day);
      const have = shifts.filter((x) => x.day === day && x.station_id === st.id && x.worker_id && x.kind !== 'sick' && x.kind !== 'leave' && !takeovers.has(x.id)).length;
      filled += Math.min(have, need);
      needed += need;
    }
    return { day, filled, needed, closed: false, short: filled < needed };
  });
}

// A lending request the manager approved and the worker has not answered yet is still in progress; everything else
// (accepted, said no, too late, refused, no longer needed) is answered.
export function lendingGroups<T extends { status: string; approved: boolean }>(rows: T[]) {
  const inProgress = rows.filter((r) => r.approved && r.status === 'pending');
  return { inProgress, answered: rows.filter((r) => !inProgress.includes(r)) };
}

// The week in the "go to a week" list, short enough not to be cut off: "26 Oct–1 Nov" / "10-26–11-01".
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortRange(monday: string, sunday: string, lang: string) {
  if (lang === 'lt') return `${monday.slice(5)}–${sunday.slice(5)}`;
  const d = (iso: string) => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`;
  return `${d(monday)}–${d(sunday)}`;
}

// The menu at the top: five items for a manager (the general manager has "All branches" first). Patterns is a tab
// inside Staff, Sent messages a tab inside Inbox: the item stays marked on those pages.
export function menuFor(role: Session['role'], t: ScheduleTexts) {
  const items = [
    { href: '/schedule', label: t.navSchedule, pages: ['/schedule'] },
    { href: '/staff', label: t.navStaff, pages: ['/staff', '/patterns'] },
    { href: '/month', label: t.navMonth, pages: ['/month'] },
    { href: '/inbox', label: t.navInbox, pages: ['/inbox', '/sent'] },
    { href: '/rules', label: t.navRules, pages: ['/rules'] },
  ];
  return role === 'gm' ? [{ href: '/branches', label: t.navAll, pages: ['/branches'] }, ...items] : items;
}
export const isCurrent = (pages: string[], current: string) => pages.some((p) => current === p || current.startsWith(`${p}/`));
