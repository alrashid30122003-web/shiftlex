// Small date helpers (no library needed). Dates are plain 'YYYY-MM-DD' strings, calculated in UTC so time zones never shift a day.

// "Today" is not here: it comes from the database clock (src/lib/clock.ts), which is the real date or the demo clock.

// Lithuanian public holidays (Labour Code Art. 123(1)); work on them is paid ≥ 2× (Art. 144(2)).
// VERIFY: Easter, Mother's Day (1st Sunday of May) and Father's Day (1st Sunday of June) move every year.
// Each holiday with its name, so the schedule can say WHICH holiday a day is (people should not have to guess).
const FIXED: Record<string, string> = {
  '01-01': 'New Year’s Day', '02-16': 'Day of Restoration of the State', '03-11': 'Day of Restoration of Independence',
  '05-01': 'Labour Day', '06-24': 'St John’s Day (Joninės)', '07-06': 'Statehood Day', '08-15': 'Assumption Day (Žolinė)',
  '11-01': 'All Saints’ Day', '11-02': 'All Souls’ Day (Vėlinės)', '12-24': 'Christmas Eve', '12-25': 'Christmas Day',
  '12-26': 'Second day of Christmas',
};
const MOVING: Record<string, string> = {
  '2026-04-05': 'Easter Sunday', '2026-04-06': 'Easter Monday', '2026-05-03': 'Mother’s Day', '2026-06-07': 'Father’s Day',
  '2027-03-28': 'Easter Sunday', '2027-03-29': 'Easter Monday', '2027-05-02': 'Mother’s Day', '2027-06-06': 'Father’s Day',
};
export const HOLIDAY_NAMES: Record<string, string> = {
  ...Object.fromEntries([2026, 2027].flatMap((year) => Object.entries(FIXED).map(([day, name]) => [`${year}-${day}`, name]))),
  ...MOVING,
};
export const HOLIDAYS = new Set(Object.keys(HOLIDAY_NAMES));
// The name of the public holiday on this date, or null on an ordinary day.
export const holidayName = (day: string): string | null => HOLIDAY_NAMES[day] ?? null;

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
// The weeks from the week of `from` to the week of `to`, for a "go to week" list: its Monday, its number, its dates
// ('30 Nov – 6 Dec') and the month it is listed under (the month of its Thursday, as ISO weeks are counted).
export function weekChoices(from: string, to: string): { monday: string; week: number; range: string; month: string }[] {
  const out = [];
  for (let m = mondayOf(from); m <= mondayOf(to) && out.length < 120; m = addDays(m, 7)) {
    const a = toDate(m), b = toDate(addDays(m, 6)), thu = toDate(addDays(m, 3));
    out.push({ monday: m, week: isoWeek(m), range: `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`,
      month: thu.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) });
  }
  return out;
}
// '26 Oct – 1 Nov 2026'
export function weekRange(monday: string) {
  const a = toDate(monday), b = toDate(addDays(monday, 6));
  return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}
