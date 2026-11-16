// Small date helpers (no library needed). Dates are plain 'YYYY-MM-DD' strings, calculated in UTC so time zones never shift a day.

// "Today" is not here: it comes from the database clock (src/lib/clock.ts), which is the real date or the demo clock.

// Lithuanian public holidays (Labour Code Art. 123(1)); work on them is paid ≥ 2× (Art. 144(2)).
// VERIFY: Easter, Mother's Day (1st Sunday of May) and Father's Day (1st Sunday of June) move every year.
export const HOLIDAYS = new Set([
  '2026-01-01', '2026-02-16', '2026-03-11', '2026-04-05', '2026-04-06', '2026-05-01', '2026-05-03', '2026-06-07',
  '2026-06-24', '2026-07-06', '2026-08-15', '2026-11-01', '2026-11-02', '2026-12-24', '2026-12-25', '2026-12-26',
  '2027-01-01', '2027-02-16', '2027-03-11', '2027-03-28', '2027-03-29', '2027-05-01', '2027-05-02', '2027-06-06',
  '2027-06-24', '2027-07-06', '2027-08-15', '2027-11-01', '2027-11-02', '2027-12-24', '2027-12-25', '2027-12-26',
]);

export const hm = (t: string) => t.slice(0, 5); // '10:00:00' → '10:00'

const toDate = (iso: string) => new Date(iso + 'T00:00:00Z');
const toIso = (d: Date) => d.toISOString().slice(0, 10);

export const addDays = (iso: string, n: number) => { const d = toDate(iso); d.setUTCDate(d.getUTCDate() + n); return toIso(d); };

// Day of week, Monday = 1 … Sunday = 7 (ISO).
export const isoDow = (iso: string) => toDate(iso).getUTCDay() || 7;

// ISO week number: the week that contains Thursday decides the year.
export function isoWeek(iso: string): number {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + 4 - isoDow(iso));
  const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - jan1) / 86400000 + 1) / 7);
}

export const mondayOf = (iso: string) => addDays(iso, 1 - isoDow(iso));
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// 'Mon 26', and the month on the 1st: 'Sun 1 Nov'
export function dayLabel(iso: string) {
  const d = toDate(iso);
  return `${WD[isoDow(iso) - 1]} ${d.getUTCDate()}${d.getUTCDate() === 1 ? ' ' + MONTHS[d.getUTCMonth()] : ''}`;
}
// 'Fri 30 Oct'
export const dayMonth = (iso: string) => { const d = toDate(iso); return `${WD[isoDow(iso) - 1]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
// 'Mon 2 Nov 2026'
export const longDay = (iso: string) => { const d = toDate(iso); return `${WD[isoDow(iso) - 1]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
// '26 Oct – 1 Nov 2026'
export function weekRange(monday: string) {
  const a = toDate(monday), b = toDate(addDays(monday, 6));
  return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}
