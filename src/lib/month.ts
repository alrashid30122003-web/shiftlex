// Month end for one branch: everything the page shows, and closing the month.
// Closing = make the files (timesheet PDF, payroll Excel, NP-SD2 list, lending acts), store them, record who they
// were sent to. After that, any change to a shift of that month is a logged correction (database trigger).
import type { Query } from './db';
import { addDays } from './dates';
import { XLSX_MIME, lendingActPdf, npSd2Pdf, payrollXlsx, timesheetPdf, type DocMeta, type LendingLine, type SickLine } from './documents';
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

  // sick days with the Sodra deadline (same rule as the deadline created by the sick report: 5 working days)
  const sickOnly = sickDays(workers, shifts, month);
  const due = await q<{ day: string; due: string }>('select d::text as day, add_working_days(d, 5)::text as due from unnest($1::date[]) d', [sickOnly.map((d) => d.day)]);
  const sick: SickLine[] = sickOnly.map((d) => ({ ...d, due: due.find((x) => x.day === d.day)?.due ?? '' }));

  // lent out = our people in another branch; lent in = another branch's people here
  const line = (s: { day: string; start_time: string; end_time: string; rate: number; zone: string; worker: string; worker_code: string; break_minutes?: number }): LendingLine =>
    ({ day: s.day, code: s.worker_code, name: s.worker, zone: s.zone, hours: hours(s), rate: s.rate, from: s.worker_code[0], to: s.zone[0] });
  const lentOut = shifts.filter((s) => s.kind === 'lent' && s.day >= from).sort((a, b) => a.day.localeCompare(b.day)).map(line);
  const lentIn = (await q<TsShift & { zone: string; worker: string; worker_code: string }>(
    `select day, start_time, end_time, rate, zone, worker, worker_code, break_minutes from v_shifts
     where branch = $1 and kind = 'lent' and day between $2 and $3 order by day`, [letter, from, to])).map(line);

  const [closed] = await q('select id, closed_at, sent_to, totals from month_closes where branch_id = $1 and month = $2', [branch.id, from]);
  const documents = await q(`select id, kind, title, filename, octet_length(content) as size from documents
                             where (branch_id = $1 or other_branch_id = $1) and month = $2 order by created_at, filename`, [branch.id, from]);
  const corrections = await q('select id, at, actor, what from corrections where branch_id = $1 and month = $2 order by id', [branch.id, from]);
  const [clock] = await q(`select app_today()::text as today, to_char(app_now() at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as now,
                                  (select accountant_email from groups where id = my_group()) as accountant`);
  return { branch, month, from, to, rows, sum: totals(rows), sick, lentOut, lentIn, closed, documents, corrections,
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
  // one act per company that received our people's hours
  const others = await q('select b.id, b.letter, b.name, c.name as company from branches b join companies c on c.id = b.company_id');
  for (const to of [...new Set(m.lentOut.map((l) => l.to))]) {
    const other = others.find((b) => b.letter === to);
    if (!other) continue;
    files.push({ kind: 'lending-act', title: `Hours lent ${letter} → ${to}: the paper between the two companies`, filename: `valandu-aktas-${letter}-${to}-${month}.pdf`, mime: 'application/pdf', other: other.id,
      content: await lendingActPdf(meta, `${m.branch.company} (${m.branch.name})`, `${other.company} (${other.name})`, m.lentOut.filter((l) => l.to === to)) });
  }

  await q(`insert into month_closes (branch_id, month, closed_at, closed_by, sent_to, totals) values ($1, $2, app_now(), $3, $4, $5::jsonb)`,
    [m.branch.id, m.from, actor.userId, m.accountant ?? 'no accountant address set', JSON.stringify({ closedBy: actor.name, sum: m.sum, rows: m.rows })]);
  for (const f of files) {
    await q(`insert into documents (branch_id, other_branch_id, kind, title, filename, mime, content, month, created_at, created_by)
             values ($1, $2, $3, $4, $5, $6, $7, $8, app_now(), $9)`,
      [m.branch.id, f.other ?? null, f.kind, f.title, f.filename, f.mime, Buffer.from(f.content), m.from, actor.userId]);
  }
  for (const g of await q('select gm_users($1) as id', [m.branch.id])) {
    await q('select notify($1, null, $2, $3, $4, false, false)', [g.id, `${label} closed`, m.accountant ? `${files.length} documents went to the accountant (${m.accountant}).` : `${files.length} documents were made and are kept in ShiftLex.`, `/month?branch=${letter}&month=${month}`]);
  }
  if (!m.accountant) return `${label} is closed. ${files.length} documents were made and are kept here. No accountant address is set yet, so nothing was sent.`;
  return `${label} is closed. ${files.length} documents were made and sent to ${m.accountant} (test mode: recorded, not really emailed).`;
}
