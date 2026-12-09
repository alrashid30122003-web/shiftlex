// Month end for one branch: everything the page shows, and closing the month.
// Closing = make the files (timesheet PDF, payroll Excel, NP-SD2 list), store them, record who they were sent to,
// and make one hours act for every restaurant that received our people's hours (src/lib/acts.ts). After that, any change to a shift of that month is a logged correction (database trigger).
import type { Query } from './db';
import { addDays } from './dates';
import { XLSX_MIME, npSd2Pdf, payrollXlsx, timesheetPdf, type DocMeta, type LendingLine, type SickLine } from './documents';
import { actNumber, loadActs, type ActLine } from './acts';
import { hours } from './rules/rules';
import { monthEnd, monthStart, sickDays, timesheet, totals, type TsLeave, type TsShift, type TsWorker } from './timesheet';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;   // 'October 2026'
export const isMonth = (s: string | undefined): s is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(s ?? '');

export async function loadMonth(q: Query, letter: string, month: string) {
  const [branch] = await q('select b.id, b.letter, b.name, c.name as company from branches b join companies c on c.id = b.company_id where b.letter = $1', [letter]);
  if (!branch) return null;
  const from = monthStart(month), to = monthEnd(month);
  const workers = await q<TsWorker>('select id, code, full_name, station, status from v_workers where branch_id = $1 order by seq', [branch.id]);
  // the branch's own people wherever they worked, starting two weeks early (a sick period may have begun last month)
  const shifts = await q<TsShift & { zone: string; worker: string; worker_code: string }>(
    `select id, worker_id, day, start_time, end_time, kind, rate, station_id, branch, zone, worker, worker_code, break_minutes from v_shifts
     where worker_id in (select id from workers where branch_id = $1) and day between $2 and $3`, [branch.id, addDays(from, -14), to]);
  // approved "leave early / come late": the missing hours and what each worker chose for them
  const leaves = await q<TsLeave>(`select worker_id, day::text as day, missing, missing_hours::float as hours, makeup_shift_id is not null as "madeUp" from leave_requests
                                  where branch_id = $1 and status = 'approved' and day between $2 and $3`, [branch.id, from, to]);
  const rows = timesheet(workers, shifts, month, letter, leaves);

  // sick days with the Sodra deadline (same rule as the deadline created by the sick report: np_sd2_due, the 15th or
  // the last day of the month after the sick day, moved to the next working day)
  const sickOnly = sickDays(workers, shifts, month);
  const due = await q<{ day: string; due: string }>('select d::text as day, np_sd2_due(d)::text as due from unnest($1::date[]) d', [sickOnly.map((d) => d.day)]);
  const sick: SickLine[] = sickOnly.map((d) => ({ ...d, due: due.find((x) => x.day === d.day)?.due ?? '' }));

  // lent out = our people in another branch; lent in = another branch's people here
  const line = (s: { id?: string; day: string; start_time: string; end_time: string; rate: number; zone: string; worker: string; worker_code: string; break_minutes?: number }): LendingLine =>
    ({ day: s.day, code: s.worker_code, name: s.worker, zone: s.zone, hours: hours(s), rate: s.rate, from: s.worker_code[0], to: s.zone[0],
      shiftId: s.id, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) });
  const lentOut = shifts.filter((s) => s.kind === 'lent' && s.day >= from).sort((a, b) => a.day.localeCompare(b.day)).map(line);
  const lentIn = (await q<TsShift & { zone: string; worker: string; worker_code: string }>(
    `select day, start_time, end_time, rate, zone, worker, worker_code, break_minutes from v_shifts
     where branch = $1 and kind = 'lent' and day between $2 and $3 order by day`, [letter, from, to])).map(line);

  const [closed] = await q('select id, closed_at, sent_to, totals from month_closes where branch_id = $1 and month = $2', [branch.id, from]);
  const documents = await q(`select id, kind, title, filename, octet_length(content) as size from documents
                             where (branch_id = $1 or other_branch_id = $1) and month = $2 order by created_at, filename`, [branch.id, from]);
  const corrections = await q('select id, at, actor, what from corrections where branch_id = $1 and month = $2 order by id', [branch.id, from]);
  // the hours acts of this month in which this restaurant lent or received hours
  const acts = await loadActs(q, { branchId: branch.id, month });
  const [clock] = await q(`select app_today()::text as today, to_char(app_now() at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as now,
                                  (select accountant_email from groups where id = my_group()) as accountant`);
  return { branch, month, from, to, rows, sum: totals(rows), sick, lentOut, lentIn, closed, documents, corrections, acts,
    today: clock.today as string, now: clock.now as string, accountant: (clock.accountant ?? null) as string | null };
}

// Close the month for one branch. Allowed from the last day of the month, once.
export async function closeMonth(q: Query, actor: { userId: string; name: string }, letter: string, month: string): Promise<string> {
  const m = await loadMonth(q, letter, month);
  if (!m) return 'Branch not found.';
  const label = `${monthLabel(month)} · ${m.branch.name}`;
  if (m.closed) return `${label} is already closed.`;
  if (m.today < m.to) return `${label} can be closed from ${m.to}, the last day of the month. Today is ${m.today}.`;

  const meta: DocMeta = { company: m.branch.company, branchName: m.branch.name, letter, month, closedAt: m.now, closedBy: actor.name };
  const files: { kind: string; title: string; filename: string; mime: string; content: Uint8Array; other?: string }[] = [
    { kind: 'timesheet', title: 'Timesheet: hours worked this month', filename: `ziniarastis-${letter}-${month}.pdf`, mime: 'application/pdf', content: await timesheetPdf(meta, m.rows, m.sum) },
    { kind: 'payroll', title: 'Hours for payroll, by type (Excel)', filename: `darbo-valandos-${letter}-${month}.xlsx`, mime: XLSX_MIME, content: await payrollXlsx(meta, m.rows, m.sick, [...m.lentOut, ...m.lentIn]) },
    { kind: 'np-sd2', title: 'List of sick-leave notices for Sodra (NP-SD2)', filename: `np-sd2-${letter}-${month}.pdf`, mime: 'application/pdf', content: await npSd2Pdf(meta, m.sick) },
  ];
  // One hours act per restaurant that received our people's hours. Its lines are fixed now; the two managers confirm
  // it afterwards. Each line carries the time the worker accepted the shift in ShiftLex.
  const others = await q('select b.id, b.letter from branches b');
  // (the offer itself is read, not the other restaurant's replacement record, which this manager may not see)
  const accepted = await q<{ code: string; day: string; zone: string; start: string; at: string }>(
    `select w.code, o.day::text as day, o.zone, to_char(o.start_time, 'HH24:MI') as start,
            to_char(o.answered_at at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as at
     from offers o join v_workers w on w.id = o.worker_id
     where o.status = 'accepted' and w.branch_id = $1 and o.day between $2 and $3`, [m.branch.id, m.from, m.to]);
  const acts: { to: string; toId: string; number: string; lines: ActLine[] }[] = [];
  for (const to of [...new Set(m.lentOut.map((l) => l.to))]) {
    const other = others.find((b) => b.letter === to);
    if (!other) continue;
    acts.push({ to, toId: other.id, number: actNumber(letter, to, month),
      lines: m.lentOut.filter((l) => l.to === to).map((l) => ({ day: l.day, code: l.code, name: l.name, zone: l.zone, start: l.start ?? '', end: l.end ?? '', hours: l.hours, rate: Number(l.rate),
        accepted: accepted.find((x) => x.code === l.code && x.day === l.day && x.zone === l.zone && x.start === l.start)?.at ?? null })) });
  }
  const made = files.length + acts.length;   // an act is a document too: it is counted with the files

  await q(`insert into month_closes (branch_id, month, closed_at, closed_by, sent_to, totals) values ($1, $2, app_now(), $3, $4, $5::jsonb)`,
    [m.branch.id, m.from, actor.userId, m.accountant ?? 'no accountant address set', JSON.stringify({ closedBy: actor.name, sum: m.sum, rows: m.rows })]);
  for (const f of files) {
    await q(`insert into documents (branch_id, other_branch_id, kind, title, filename, mime, content, month, created_at, created_by)
             values ($1, $2, $3, $4, $5, $6, $7, $8, app_now(), $9)`,
      [m.branch.id, f.other ?? null, f.kind, f.title, f.filename, f.mime, Buffer.from(f.content), m.from, actor.userId]);
  }
  for (const act of acts) {
    await q(`insert into lending_acts (from_branch, to_branch, month, number, lines, hours, created_at, created_by)
             values ($1, $2, $3, $4, $5::jsonb, $6, app_now(), $7)`,
      [m.branch.id, act.toId, m.from, act.number, JSON.stringify(act.lines), act.lines.reduce((n, l) => n + l.hours, 0), actor.userId]);
    // both managers are asked to confirm (the one who is closing the month reads it on this page anyway)
    for (const [branchId, l] of [[m.branch.id, letter], [act.toId, act.to]] as const) {
      for (const mgr of await q('select managers_of($1) as id', [branchId])) {
        await q('select notify($1, null, $2, $3, $4, false, false)', [mgr.id, `Hours act ${act.number}: your confirmation is needed`,
          `Branch ${letter} lent hours to branch ${act.to} in ${monthLabel(month)}. Open Month end to look at the act and confirm it.`, `/month?branch=${l}&month=${month}#acts`]);
      }
    }
  }
  for (const g of await q('select gm_users($1) as id', [m.branch.id])) {
    await q('select notify($1, null, $2, $3, $4, false, false)', [g.id, `${label} closed`, m.accountant ? `${made} documents went to the accountant (${m.accountant}).` : `${made} documents were made and are kept in ShiftLex.`, `/month?branch=${letter}&month=${month}`]);
  }
  if (!m.accountant) return `${label} is closed. ${made} documents were made and are kept here. No accountant address is set yet, so nothing was sent.`;
  return `${label} is closed. ${made} documents were made and sent to ${m.accountant} (test mode: recorded, not really emailed).`;
}
