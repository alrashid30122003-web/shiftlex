// Tests for the month-end timesheet (hours by type, sick days, lent hours). Run: npm test
import { describe, expect, it } from 'vitest';
import { monthEnd, timesheet, totals, type TsLeave, type TsShift, type TsWorker } from './timesheet';

const worker = (id: string, status = 'active'): TsWorker => ({ id, code: id, full_name: id, station: 'Grill', status });
const sh = (w: string, day: string, kind = 'planned', rate = 1, branch = 'B', start = '10:00', end = '22:00'): TsShift =>
  ({ id: `${w}-${day}-${kind}`, worker_id: w, day, start_time: start, end_time: end, kind, rate, branch });
const oct = (d: number) => `2026-10-${String(d).padStart(2, '0')}`;
const line = (rows: ReturnType<typeof timesheet>, id: string) => rows.find((r) => r.worker.id === id)!;

describe('month helpers', () => {
  it('knows the last day of a month', () => {
    expect(monthEnd('2026-10')).toBe('2026-10-31');
    expect(monthEnd('2026-11')).toBe('2026-11-30');
    expect(monthEnd('2028-02')).toBe('2028-02-29');
  });
});

describe('the demo story in the October timesheet (branch B)', () => {
  const shifts = [
    // Jonas: Mon–Wed worked, Thursday sick
    sh('Jonas', oct(26)), sh('Jonas', oct(27)), sh('Jonas', oct(28)), sh('Jonas', oct(29), 'sick'),
    // Eglė: covers Thursday at 2×, then her own Fri–Sat; Sunday 1 Nov (holiday, 2×) is November
    sh('Egle', oct(29), 'cover', 2), sh('Egle', oct(30)), sh('Egle', oct(31)), sh('Egle', '2026-11-01', 'planned', 2),
    // Paulius: lent to branch C on Thursday at 2×, then his own Fri–Sat
    sh('Paulius', oct(29), 'lent', 2, 'C'), sh('Paulius', oct(30)), sh('Paulius', oct(31)),
  ];
  const rows = timesheet([worker('Jonas'), worker('Egle'), worker('Paulius')], shifts, '2026-10', 'B');

  it('Jonas: 36 h worked and 1 sick day paid by the employer', () => {
    expect(line(rows, 'Jonas')).toMatchObject({ normal: 36, double: 0, sickEmployer: 1, sickSodra: 0, total: 36 });
  });
  it('Eglė: 24 h at 1× and 12 h at 2× for the cover; 1 November is not in October', () => {
    expect(line(rows, 'Egle')).toMatchObject({ normal: 24, double: 12, lent: 0, total: 36 });
  });
  it('Paulius: 12 lent hours to branch C, counted apart from his own 24 h', () => {
    expect(line(rows, 'Paulius')).toMatchObject({ normal: 24, double: 0, lent: 12, lentTo: ['C'], total: 36 });
  });
  it('the bottom line adds up', () => {
    expect(totals(rows)).toMatchObject({ normal: 84, double: 12, lent: 12, sickEmployer: 1, total: 108 });
  });
});

describe('sick days: employer pays the first two of a period, Sodra from the third', () => {
  it('4 sick shifts in a row = 2 employer + 2 Sodra', () => {
    const rows = timesheet([worker('A')], [26, 27, 28, 29].map((d) => sh('A', oct(d), 'sick')), '2026-10', 'B');
    expect(line(rows, 'A')).toMatchObject({ sickEmployer: 2, sickSodra: 2, total: 0 });
  });
  it('a worked shift in between starts a new period', () => {
    const rows = timesheet([worker('A')], [sh('A', oct(26), 'sick'), sh('A', oct(27), 'sick'), sh('A', oct(28)), sh('A', oct(29), 'sick')], '2026-10', 'B');
    expect(line(rows, 'A')).toMatchObject({ sickEmployer: 3, sickSodra: 0, normal: 12 });
  });
  it('a period that began last month keeps counting: day 3 on 1 October is paid by Sodra', () => {
    const rows = timesheet([worker('A')], [sh('A', '2026-09-29', 'sick'), sh('A', '2026-09-30', 'sick'), sh('A', oct(1), 'sick')], '2026-10', 'B');
    expect(line(rows, 'A')).toMatchObject({ sickEmployer: 0, sickSodra: 1 });
  });
});

describe('other columns', () => {
  it('leave days, night hours (part of the total) and R4 (average above 48 h a week)', () => {
    const everyDay = Array.from({ length: 31 }, (_, i) => sh('Busy', oct(i + 1), 'planned', 1, 'B', '10:00', '18:00')); // 31 × 8 h = 56 h a week
    const rows = timesheet([worker('Busy'), worker('Night'), worker('Off')],
      [...everyDay, sh('Night', oct(5), 'planned', 1.5, 'B', '18:00', '02:00'), sh('Off', oct(6), 'leave')], '2026-10', 'B');
    expect(line(rows, 'Busy')).toMatchObject({ total: 248, avgWeek: 56, overAverage: true });
    expect(line(rows, 'Night')).toMatchObject({ normal: 8, night: 4, total: 8, overAverage: false });   // 18:00–02:00: 4 h after 22:00
    expect(line(rows, 'Off')).toMatchObject({ leave: 1, total: 0 });
  });
  it('an archived worker appears only while they still have hours in the month', () => {
    const rows = timesheet([worker('Gone', 'archived'), worker('Left', 'archived')], [sh('Left', oct(2))], '2026-10', 'B');
    expect(rows.map((r) => r.worker.id)).toEqual(['Left']);
  });
  it('unpaid breaks are not working time: 09:00–23:00 with a 2 h break counts 12 h', () => {
    const rows = timesheet([worker('K')], [{ ...sh('K', oct(9), 'planned', 1, 'B', '09:00', '23:00'), break_minutes: 120 }], '2026-10', 'B');
    expect(line(rows, 'K')).toMatchObject({ normal: 12, night: 1, total: 12 });
  });
});

describe('leave early / come late in the timesheet', () => {
  // each of them left at 17:00 on Friday 30 Oct (7 h worked instead of 12); Lukas took the last 5 hours at 2×
  const friday = (w: string) => sh(w, oct(30), 'planned', 1, 'B', '10:00', '17:00');
  const leave = (worker_id: string, missing: TsLeave['missing'], madeUp = false): TsLeave => ({ worker_id, day: oct(30), missing, hours: 5, madeUp });

  it('(d) the three choices for the missing hours give three different lines; the person who took over has 5 h at 2×', () => {
    const shifts = [friday('Unpaid'), friday('Holiday'), friday('Owes'), friday('Paid back'), sh('Paid back', oct(29), 'planned', 1, 'B', '10:00', '15:00'),
      sh('Lukas', oct(30), 'cover', 2, 'B', '17:00', '22:00')];
    const rows = timesheet(['Unpaid', 'Holiday', 'Owes', 'Paid back', 'Lukas'].map((w) => worker(w)), shifts, '2026-10', 'B',
      [leave('Unpaid', 'unpaid'), leave('Holiday', 'holiday'), leave('Owes', 'makeup'), leave('Paid back', 'makeup', true)]);
    expect(line(rows, 'Unpaid')).toMatchObject({ normal: 7, total: 7, unpaid: 5, holiday: 0, owed: 0 });
    expect(line(rows, 'Holiday')).toMatchObject({ normal: 7, total: 7, unpaid: 0, holiday: 5, owed: 0 });
    expect(line(rows, 'Owes')).toMatchObject({ normal: 7, total: 7, unpaid: 0, holiday: 0, owed: 5 });          // still to make up this month
    expect(line(rows, 'Paid back')).toMatchObject({ normal: 12, total: 12, unpaid: 0, holiday: 0, owed: 0 });  // 7 h + the 5 h worked on another day
    expect(line(rows, 'Lukas')).toMatchObject({ normal: 0, double: 5, total: 5 });
    expect(totals(rows)).toMatchObject({ unpaid: 5, holiday: 5, owed: 5 });
  });

  it('a request of another month is not counted', () => {
    const rows = timesheet([worker('A')], [friday('A')], '2026-10', 'B', [{ worker_id: 'A', day: '2026-11-02', missing: 'unpaid', hours: 5, madeUp: false }]);
    expect(line(rows, 'A').unpaid).toBe(0);
  });
});

