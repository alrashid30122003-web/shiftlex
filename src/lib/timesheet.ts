// The month-end timesheet: one line per worker with hours by type — never money (payroll does the money).
// Pure TypeScript: shifts in → lines out, so it is tested on its own (timesheet.test.ts).
import { checkAverage, hours, nightMinutes, type WorkShift } from './rules/rules';

export type TsWorker = { id: string; code: string; full_name: string; station: string | null; status: string };
// a shift of one of the branch's own workers; `branch` = letter of the branch where it was worked
export type TsShift = WorkShift & { branch: string };
export type TimesheetRow = {
  worker: TsWorker;
  normal: number;        // hours at 1× (after unpaid breaks)
  double: number;        // hours at 2× in the own branch: public holiday or accepted cover on a rest day (Art. 144(1–2))
  night: number;         // of all worked hours, those between 22:00 and 06:00 — payroll adds ≥ 1.5× for them (Art. 117, 144(3)). VERIFY: a break inside the night is not subtracted.
  lent: number;          // hours worked in another branch: paid by the own company, charged to the other on the lending act
  lentTo: string[];
  sickEmployer: number;  // sick days paid by the employer
  sickSodra: number;     // sick days paid by Sodra
  leave: number;         // leave days
  total: number;         // all worked hours
  avgWeek: number;       // average worked hours a week over the month
  overAverage: boolean;  // R4: average over the accounting period above 48 h (Art. 114(1), 119(3))
  // hours not worked after leaving early or coming late (never part of `total`), by what the worker chose:
  unpaid: number;        // not paid
  holiday: number;       // taken from the holiday days
  owed: number;          // to be worked another day this month, not planned yet (planned ones are ordinary hours of that day)
};
// an approved "leave early / come late": the worked hours that are missing and what the worker chose for them
export type TsLeave = { worker_id: string; day: string; missing: 'unpaid' | 'holiday' | 'makeup'; hours: number; madeUp: boolean };
export type SickDay = { worker: TsWorker; day: string; payer: 'employer' | 'sodra' };

export const monthStart = (month: string) => `${month}-01`;
export function monthEnd(month: string) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // day 0 of the next month = last day of this one
}
const byDay = (a: TsShift, b: TsShift) => a.day.localeCompare(b.day);

// Every sick day of the month and who pays it. Sick pay: the employer pays the first 2 days of a sick period
// that fall on the schedule, Sodra from day 3.
// VERIFY: a sick period is read here as sick shifts in a row; a worked shift ends it.
// `shifts` may start before the month, so a period that began earlier is counted right; only days in the month are returned.
export function sickDays(workers: TsWorker[], shifts: TsShift[], month: string): SickDay[] {
  const from = monthStart(month), to = monthEnd(month);
  return workers.flatMap((worker) => {
    const out: SickDay[] = [];
    let run = 0;
    for (const s of shifts.filter((x) => x.worker_id === worker.id).sort(byDay)) {
      if (s.kind !== 'sick') { run = 0; continue; }
      run++;
      if (s.day >= from && s.day <= to) out.push({ worker, day: s.day, payer: run <= 2 ? 'employer' : 'sodra' });
    }
    return out;
  }).sort((a, b) => a.day.localeCompare(b.day) || a.worker.code.localeCompare(b.worker.code));
}

// One line per worker. `home` = letter of the branch that employs these workers.
export function timesheet(workers: TsWorker[], shifts: TsShift[], month: string, home: string, leaves: TsLeave[] = []): TimesheetRow[] {
  const from = monthStart(month), to = monthEnd(month);
  const weeks = ((Date.parse(to) - Date.parse(from)) / 86400000 + 1) / 7;
  const sick = sickDays(workers, shifts, month);
  return workers.map((worker) => {
    const mine = shifts.filter((s) => s.worker_id === worker.id);
    const row: TimesheetRow = { worker, normal: 0, double: 0, night: 0, lent: 0, lentTo: [], sickEmployer: 0, sickSodra: 0, leave: 0, total: 0, avgWeek: 0, overAverage: false, unpaid: 0, holiday: 0, owed: 0 };
    row.sickEmployer = sick.filter((d) => d.worker.id === worker.id && d.payer === 'employer').length;
    row.sickSodra = sick.filter((d) => d.worker.id === worker.id && d.payer === 'sodra').length;
    for (const s of mine) {
      if (s.day < from || s.day > to || s.kind === 'sick') continue;
      if (s.kind === 'leave') { row.leave++; continue; }
      const h = hours(s);
      row.night += nightMinutes(s) / 60;
      if (s.kind === 'lent' || s.branch !== home) { row.lent += h; if (!row.lentTo.includes(s.branch)) row.lentTo.push(s.branch); }
      else if (s.rate >= 2) row.double += h;
      else row.normal += h;
    }
    for (const l of leaves.filter((x) => x.worker_id === worker.id && x.day >= from && x.day <= to)) {
      if (l.missing === 'unpaid') row.unpaid += l.hours;
      else if (l.missing === 'holiday') row.holiday += l.hours;
      else if (!l.madeUp) row.owed += l.hours;
    }
    row.total = row.normal + row.double + row.lent;   // night hours are part of these, listed apart for the extra pay
    row.avgWeek = Math.round((row.total / weeks) * 10) / 10;
    row.overAverage = checkAverage(mine, from, to).length > 0;
    return row;
  })
    // someone who left stays on the timesheet only for months in which they still have something
    .filter((r) => r.worker.status !== 'archived' || r.total + r.sickEmployer + r.sickSodra + r.leave + r.unpaid + r.holiday + r.owed > 0);
}

// The bottom line of the timesheet.
export function totals(rows: TimesheetRow[]) {
  const sum = (k: 'normal' | 'double' | 'night' | 'lent' | 'sickEmployer' | 'sickSodra' | 'leave' | 'total' | 'unpaid' | 'holiday' | 'owed') => rows.reduce((n, r) => n + r[k], 0);
  return { normal: sum('normal'), double: sum('double'), night: sum('night'), lent: sum('lent'), sickEmployer: sum('sickEmployer'), sickSodra: sum('sickSodra'), leave: sum('leave'), total: sum('total'),
    unpaid: sum('unpaid'), holiday: sum('holiday'), owed: sum('owed') };
}
export type Totals = ReturnType<typeof totals>;
