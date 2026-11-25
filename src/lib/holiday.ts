// Annual leave: the worker asks, the written request (prašymas) is made automatically, the manager answers.
// The rules themselves live in the database (request_holiday, answer_holiday, holiday_left); this file reads what the
// pages show and makes the PDF.
import type { Query } from './db';
import { pdf } from './documents';

export type HolidayRow = {
  id: string; worker_id: string; worker_name: string; from_day: string; to_day: string; days: number;
  status: 'waiting' | 'approved' | 'refused'; comment: string | null; file_id: string | null;
  paid: boolean;   // false = unpaid days off: they do not use the yearly holiday days
};
export const HOLIDAY_COLUMNS = 'id, worker_id, worker_name, from_day::text as from_day, to_day::text as to_day, days, status, comment, file_id, paid';

const LT_WD = ['pirmadienis', 'antradienis', 'trečiadienis', 'ketvirtadienis', 'penktadienis', 'šeštadienis', 'sekmadienis'];
const weekdayLt = (iso: string) => LT_WD[(new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7];

// The written request for annual leave, in Lithuanian (it is a paper for the employer's files). One line per working
// day that the leave uses. VERIFY: the wording a real employer wants on a "prašymas dėl kasmetinių atostogų"; here it
// names who asks, the dates, the working days counted, and that it was sent in ShiftLex under the worker's own login.
export function holidayRequestPdf(r: { company: string; branch: string; worker: string; code: string; from: string; to: string;
                                       days: { day: string; start: string; end: string }[]; sentAt: string; paid?: boolean }) {
  // VERIFY: unpaid leave (nemokamos atostogos) is Labour Code Art. 137; the wording of such a request
  const paid = r.paid !== false;
  return pdf({
    title: 'PRAŠYMAS',
    subtitle: paid ? 'dėl kasmetinių atostogų' : 'dėl nemokamų atostogų',
    intro: [`${r.company} · ${r.branch} · padalinio vadovui`, `Darbuotojas: ${r.worker} (${r.code})`,
      `Prašau suteikti ${paid ? 'kasmetines' : 'nemokamas'} atostogas nuo ${r.from} iki ${r.to} (${r.days.length} darbo d. pagal darbo grafiką).`],
    table: {
      head: ['Darbo diena', 'Savaitės diena', 'Pamaina pagal grafiką'], widths: [110, 140, 160],
      rows: r.days.map((d) => [d.day, weekdayLt(d.day), `${d.start}–${d.end}`]),
    },
    empty: 'Nurodytu laikotarpiu darbo dienų pagal grafiką nėra.',
    signatures: [],
    closing: ['Pateikimas:', `Prašymas pateiktas sistemoje ShiftLex ${r.sentAt}, darbuotojui prisijungus savo vardu.`],
    footer: `Pateikta ${r.sentAt} · sugeneravo ShiftLex`,
  });
}

// What the worker's Holiday page shows: the days of the year, what is used and waiting, the planned working days she
// can pick from (for the live "this uses X of your days"), and her requests.
export async function loadMyHoliday(q: Query, workerId: string, today: string) {
  const year = Number(today.slice(0, 4));
  const [me] = await q<{ leave_days: number; left: number | null }>(
    'select leave_days::float as leave_days, holiday_left($1, $2)::float as left from workers where id = $1', [workerId, year]);
  const requests = await q<HolidayRow>(`select ${HOLIDAY_COLUMNS} from holiday_requests where worker_id = $1 order by from_day desc limit 20`, [workerId]);
  const workDays = (await q<{ day: string }>(
    "select day::text as day from v_shifts where worker_id = $1 and kind = 'planned' and day >= $2 order by day", [workerId, today])).map((r) => r.day);
  const waiting = requests.filter((r) => r.status === 'waiting' && r.paid && r.from_day.startsWith(String(year))).reduce((n, r) => n + r.days, 0);
  const total = me?.leave_days ?? 0, left = me?.left ?? 0;
  return { year, total, left, used: total - left, waiting, free: left - waiting, workDays, requests };
}

// The worker sends a request: count her working days, make the PDF, store both in one step (request_holiday checks
// everything again inside the database). Returns the manager's name; an error carries a short code (see worker-texts.ts).
// paid = false: unpaid days off, which do not use the yearly holiday days.
export async function sendHoliday(q: Query, workerId: string, from: string, to: string, paid = true): Promise<string> {
  const [w] = await q('select w.full_name, w.code, b.name as branch, c.name as company from v_workers w join branches b on b.id = w.branch_id join companies c on c.id = b.company_id where w.id = $1', [workerId]);
  const days = await q<{ day: string; start: string; end: string }>(
    `select day::text as day, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as end from v_shifts
     where worker_id = $1 and kind = 'planned' and day between $2 and $3 order by day`, [workerId, from, to]);
  const [{ now }] = await q<{ now: string }>("select to_char(app_now() at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as now");
  const file = await holidayRequestPdf({ company: w?.company ?? '', branch: w?.branch ?? '', worker: w?.full_name ?? '', code: w?.code ?? '', from, to, days, sentAt: now, paid });
  const [{ m }] = await q<{ m: string }>('select request_holiday($1, $2, $3, $4, $5) as m',
    [from, to, paid, `prasymas-${paid ? 'atostogos' : 'nemokamos'}-${w?.code ?? 'x'}-${from}.pdf`, Buffer.from(file)]);
  return m;
}

// The manager's cards: every waiting request of the branch with what the manager needs to decide — the working days
// it uses, how many days the worker has left, who of the same station is free on each of those days, and whether a
// colleague of the same station is already on leave then.
export type HolidayCard = HolidayRow & { code: string; station: string | null; left: number; days_list: { day: string; free: string[]; alsoOnLeave: string[] }[] };
export async function holidayCards(q: Query, branchId: string): Promise<HolidayCard[]> {
  const waiting = await q<HolidayRow>(`select ${HOLIDAY_COLUMNS} from holiday_requests where branch_id = $1 and status = 'waiting' order by created_at`, [branchId]);
  const cards: HolidayCard[] = [];
  for (const r of waiting) {
    const [w] = await q<{ code: string; station: string | null; station_id: string | null; left: number }>(
      'select code, station, station_id, holiday_left(id, $2)::float as left from v_workers where id = $1', [r.worker_id, Number(r.from_day.slice(0, 4))]);
    // colleagues who work at the same station, or are trained for it
    const mates = w?.station_id ? await q<{ id: string; full_name: string }>(
      `select id, full_name from v_workers where branch_id = $1 and status = 'active' and id <> $2
       and (station_id = $3 or (select code from stations where id = $3) = any(trained)) order by seq`, [branchId, r.worker_id, w.station_id]) : [];
    const mine = await q<{ day: string }>("select day::text as day from v_shifts where worker_id = $1 and kind = 'planned' and day between $2 and $3 order by day", [r.worker_id, r.from_day, r.to_day]);
    const theirs = mates.length ? await q<{ worker_id: string; day: string; kind: string }>(
      'select worker_id, day::text as day, kind from v_shifts where worker_id = any($1::uuid[]) and day between $2 and $3', [mates.map((m) => m.id), r.from_day, r.to_day]) : [];
    cards.push({ ...r, code: w?.code ?? '', station: w?.station ?? null, left: w?.left ?? 0,
      days_list: mine.map(({ day }) => ({ day,
        free: mates.filter((m) => !theirs.some((s) => s.worker_id === m.id && s.day === day)).map((m) => m.full_name),
        alsoOnLeave: mates.filter((m) => theirs.some((s) => s.worker_id === m.id && s.day === day && s.kind === 'leave')).map((m) => m.full_name) })) });
  }
  return cards;
}
