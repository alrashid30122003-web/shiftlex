// Worker requests besides holiday and leave early: swapping a shift with a colleague, days I can't work, and a work
// certificate or a change of personal data. The rules live in the database (request_swap, answer_swap_colleague,
// swap_checked, answer_swap, request_unavailable, answer_unavailable, request_data, answer_data); this file checks
// the Labour Code for a swap, gathers what the pages show, and makes the work certificate.
import { asUser, type Query } from './db';
import { SYSTEM_USER } from './cover';
import { addDays } from './dates';
import { checkWorker, type WorkShift } from './rules/rules';
import { oneLine } from './rules/messages';
import { pdf } from './documents';

export type SwapRow = {
  id: string; worker_id: string; worker_name: string; shift_id: string; colleague_id: string; colleague_name: string; their_shift_id: string;
  my_day: string; my_time: string; their_day: string; their_time: string;
  status: 'asked' | 'declined' | 'checking' | 'waiting' | 'broken' | 'approved' | 'refused'; problem: string | null; comment: string | null;
};
export const SWAP_COLUMNS = `id, worker_id, worker_name, shift_id, colleague_id, colleague_name, their_shift_id, my_day::text as my_day, my_time,
  their_day::text as their_day, their_time, status, problem, comment`;
export type DaysRow = { id: string; worker_id: string; worker_name: string; from_day: string; to_day: string; reason: string | null; wants_extra: boolean; status: 'waiting' | 'approved' | 'refused'; comment: string | null };
export const DAYS_COLUMNS = 'id, worker_id, worker_name, from_day::text as from_day, to_day::text as to_day, reason, wants_extra, status, comment';
export type DataKind = 'certificate' | 'bank_account' | 'phone' | 'address';
export type DataRow = { id: string; worker_id: string; worker_name: string; kind: DataKind; new_value: string | null; note: string | null; status: 'waiting' | 'approved' | 'refused'; comment: string | null; file_id: string | null };
export const DATA_COLUMNS = 'id, worker_id, worker_name, kind, new_value, note, status, comment, file_id';
export const DATA_KINDS: DataKind[] = ['certificate', 'bank_account', 'phone', 'address'];

// ---------- swap: the Labour Code check ----------
// Both people's shifts a week before and after both days, with the two shifts changing hands; every rule that ends in
// an error, in one plain sentence each, with whose week it is. null = the swap keeps every rule.
// `q` must be able to read both people's shifts: the system, or their manager.
export async function swapProblems(q: Query, r: Pick<SwapRow, 'worker_id' | 'worker_name' | 'colleague_id' | 'colleague_name' | 'shift_id' | 'their_shift_id' | 'my_day' | 'their_day'>): Promise<string | null> {
  const [first, last] = [r.my_day, r.their_day].sort();
  const around = await q<WorkShift>(
    `select id, worker_id, day::text as day, start_time, end_time, kind, rate, station_id, break_minutes from shifts
     where worker_id = any($1::uuid[]) and kind <> 'cancelled' and day between $2 and $3`, [[r.worker_id, r.colleague_id], addDays(first, -7), addDays(last, 7)]);
  const after = around.map((s) => (s.id === r.shift_id ? { ...s, worker_id: r.colleague_id } : s.id === r.their_shift_id ? { ...s, worker_id: r.worker_id } : s));
  const lines: string[] = [];
  for (const [id, name] of [[r.worker_id, r.worker_name], [r.colleague_id, r.colleague_name]] as const) {
    for (const v of checkWorker(after.filter((s) => s.worker_id === id), { from: addDays(first, -6), to: addDays(last, 6) }).filter((x) => x.level === 'error')) {
      const line = `${name}: ${oneLine(v)}`;
      if (!lines.includes(line)) lines.push(line);
    }
  }
  return lines.length ? lines.join(' ') : null;
}

// After the colleague's yes: the system checks the rules and moves the request on (to the manager, or stops it).
// checkSwapWith runs on a connection that is already the system (tests use it inside their own transaction).
export async function checkSwapWith(q: Query, requestId: string): Promise<'waiting' | 'broken'> {
  const [r] = await q<SwapRow>(`select ${SWAP_COLUMNS} from swap_requests where id = $1`, [requestId]);
  const problem = r ? await swapProblems(q, r) : 'Request not found';
  return (await q<{ s: 'waiting' | 'broken' }>('select swap_checked($1, $2) as s', [requestId, problem]))[0].s;
}
export const checkSwap = (requestId: string) => asUser(SYSTEM_USER, (q) => checkSwapWith(q, requestId));

// ---------- the worker's Requests page ----------
export type SwapOption = { o_colleague: string; o_name: string; o_shift: string; o_day: string; o_start: string; o_end: string; o_station: string };

export async function loadMyRequests(q: Query, workerId: string, today: string) {
  const swaps = await q<SwapRow>(`select ${SWAP_COLUMNS} from swap_requests where worker_id = $1 or colleague_id = $1 order by created_at desc limit 20`, [workerId]);
  const days = await q<DaysRow>(`select ${DAYS_COLUMNS} from unavailable_requests where worker_id = $1 order by created_at desc limit 20`, [workerId]);
  const data = await q<DataRow>(`select ${DATA_COLUMNS} from data_requests where worker_id = $1 order by created_at desc limit 20`, [workerId]);
  // for "swap a shift": my coming shifts that are not in a swap yet, and the colleagues I may ask with theirs
  const myShifts = await q<{ id: string; day: string; start: string; end: string; station: string }>(
    `select s.id, s.day::text as day, to_char(s.start_time, 'HH24:MI') as start, to_char(s.end_time, 'HH24:MI') as end, s.station from v_shifts s
     where s.worker_id = $1 and s.kind = 'planned' and s.day between $2 and $2::date + 42
       and not exists (select 1 from swap_requests r where r.status in ('asked', 'checking', 'waiting') and (r.shift_id = s.id or r.their_shift_id = s.id))
     order by s.day`, [workerId, today]);
  const options = await q<SwapOption>(`select o_colleague, o_name, o_shift, o_day::text as o_day, to_char(o_start, 'HH24:MI') as o_start,
                                         to_char(o_end, 'HH24:MI') as o_end, o_station from swap_options()`);
  // what is on file now, shown next to "change my phone / bank account / address"
  const [now] = await q<{ phone: string | null; bank_account: string | null; address: string | null }>(
    'select w.phone, p.bank_account, p.address from v_workers w left join worker_private p on p.worker_id = w.id where w.id = $1', [workerId]);
  return { swaps, incoming: swaps.filter((s) => s.colleague_id === workerId && s.status === 'asked'), days, data, myShifts, options,
    current: now ?? { phone: null, bank_account: null, address: null } };
}

// ---------- the manager's cards (the Requests box of the schedule) ----------
// A swap both agreed to, with the rule check done again now (the schedule may have changed since).
export async function swapCards(q: Query, branchId: string) {
  const rows = await q<SwapRow>(`select ${SWAP_COLUMNS} from swap_requests where branch_id = $1 and status = 'waiting' order by created_at`, [branchId]);
  return Promise.all(rows.map(async (r) => ({ ...r, problemNow: await swapProblems(q, r) })));
}
// Days someone can't work, with the shifts they already have on those days (approving does not remove them).
export async function daysCards(q: Query, branchId: string) {
  const rows = await q<DaysRow>(`select ${DAYS_COLUMNS} from unavailable_requests where branch_id = $1 and status = 'waiting' order by from_day`, [branchId]);
  return Promise.all(rows.map(async (r) => ({ ...r,
    planned: (await q<{ day: string }>("select day::text as day from v_shifts where worker_id = $1 and kind in ('planned', 'cover') and day between $2 and $3 order by day",
      [r.worker_id, r.from_day, r.to_day])).map((x) => x.day) })));
}
// A certificate or a change of data, with what is on file now.
export async function dataCards(q: Query, branchId: string) {
  return q<DataRow & { now: string | null; code: string }>(
    `select ${DATA_COLUMNS.split(', ').map((c) => `d.${c}`).join(', ')}, w.code,
            case d.kind when 'phone' then w.phone when 'bank_account' then p.bank_account when 'address' then p.address end as now
     from data_requests d join v_workers w on w.id = d.worker_id left join worker_private p on p.worker_id = d.worker_id
     where d.branch_id = $1 and d.status = 'waiting' order by d.created_at`, [branchId]);
}
// For planning: the days on this week's grid that people can't work (approved, or asked and not answered yet), and
// who would like extra shifts.
export async function availability(q: Query, branchId: string, from: string, to: string) {
  const days = await q<{ worker_id: string; day: string; status: 'approved' | 'waiting'; reason: string | null }>(
    `select u.worker_id, d::date::text as day, u.status, u.reason from unavailable_requests u, generate_series(greatest(u.from_day, $2::date), least(u.to_day, $3::date), interval '1 day') d
     where u.branch_id = $1 and u.status in ('approved', 'waiting') and u.from_day <= $3 and u.to_day >= $2`, [branchId, from, to]);
  const extra = (await q<{ id: string }>('select wants_extra(array(select id from workers where branch_id = $1)) as id', [branchId])).map((r) => r.id);
  return { days, extra };
}

// ---------- the work certificate ----------
// "Pažyma iš darbo", in Lithuanian (it is handed to a bank, an embassy, a school…). VERIFY: what a real employer writes
// on such a certificate and who signs it; here it states the facts ShiftLex knows and that the manager confirmed it.
export function workCertificatePdf(c: { company: string; branch: string; worker: string; code: string; job: string | null; started: string | null;
                                        contract: 'permanent' | 'fixed'; until: string | null; purpose: string | null; manager: string; at: string }) {
  return pdf({
    title: 'PAŽYMA',
    subtitle: `apie darbą · ${c.company}`,
    intro: [`Pažymime, kad ${c.worker} (${c.code}) dirba ${c.company}, padalinyje „${c.branch}“.`,
      c.purpose ? `Pažyma išduota pateikti: ${c.purpose}.` : 'Pažyma išduota darbuotojo prašymu.'],
    table: {
      head: ['Duomenys', 'Reikšmė'], widths: [160, 300],
      rows: [['Darbuotojas', `${c.worker} (${c.code})`], ['Darbovietė', `${c.company}, ${c.branch}`], ['Pareigos (darbo vieta)', c.job ?? '–'],
        ['Dirba nuo', c.started ?? '–'], ['Darbo sutartis', c.contract === 'fixed' ? `terminuota${c.until ? `, iki ${c.until}` : ''}` : 'neterminuota']],
    },
    signatures: [],
    closing: ['Patvirtinimas:', `Pažymą patvirtino ${c.manager} sistemoje ShiftLex ${c.at}, prisijungęs (-usi) savo vardu.`],
    footer: `Išduota ${c.at} · sugeneravo ShiftLex`,
  });
}

// The manager says yes to a certificate: gather the facts and make the PDF (answer_data stores it in Documents).
export async function certificateFor(q: Query, requestId: string, managerName: string) {
  const [d] = await q<{ worker_id: string; note: string | null }>('select worker_id, note from data_requests where id = $1', [requestId]);
  if (!d) return null;
  const [w] = await q<{ full_name: string; code: string; station: string | null; started: string | null; contract_type: 'permanent' | 'fixed'; contract_until: string | null; branch: string; company: string; at: string }>(
    `select v.full_name, v.code, v.station, w.started::text as started, w.contract_type, w.contract_until::text as contract_until, b.name as branch, c.name as company,
            to_char(app_now() at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as at
     from workers w join v_workers v on v.id = w.id join branches b on b.id = w.branch_id join companies c on c.id = b.company_id where w.id = $1`, [d.worker_id]);
  const file = await workCertificatePdf({ company: w.company, branch: w.branch, worker: w.full_name, code: w.code, job: w.station, started: w.started,
    contract: w.contract_type, until: w.contract_until, purpose: d.note, manager: managerName, at: w.at });
  return { file: Buffer.from(file), filename: `pazyma-${w.code}-${w.at.slice(0, 10)}.pdf` };
}
