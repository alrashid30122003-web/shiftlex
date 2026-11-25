// "My records" on the worker's Documents page: the extra shifts she accepted, the swaps that were approved, the hours
// she worked in other restaurants, and her hours by month ("October: 168 h, 12 h double pay"). Only her own: the
// database returns nothing else to a worker.
import type { Query } from './db';
import { monthSoFar, paidHours } from './worker';

export type RecordOffer = { day: string; start: string; end: string; zone: string; rate: number; answered_at: Date | null };
export type RecordSwap = { gave: string; took: string; other: string };
export type RecordLent = { day: string; zone: string; restaurant: string | null; hours: number; rate: number };
export type RecordMonth = { month: string; hours: number; double: number };

export async function loadRecords(q: Query, workerId: string, today: string) {
  const offers = await q<RecordOffer>(
    `select day::text as day, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as end, zone, rate::float as rate, answered_at
     from offers where worker_id = $1 and status = 'accepted' order by day desc limit 50`, [workerId]);
  const swaps = (await q<{ worker_id: string; my_day: string; their_day: string; worker_name: string; colleague_name: string }>(
    `select worker_id, my_day::text as my_day, their_day::text as their_day, worker_name, colleague_name from swap_requests
     where (worker_id = $1 or colleague_id = $1) and status = 'approved' order by greatest(my_day, their_day) desc limit 50`, [workerId]))
    .map((r): RecordSwap => (r.worker_id === workerId ? { gave: r.my_day, took: r.their_day, other: r.colleague_name } : { gave: r.their_day, took: r.my_day, other: r.worker_name }));
  const lentRows = await q<{ day: string; zone: string; start_time: string; end_time: string; break_minutes: number; rate: number; kind: string; restaurant: string | null }>(
    `select s.day::text as day, s.zone, s.start_time, s.end_time, s.break_minutes, s.rate::float as rate, s.kind,
            (select b.name from branches b where b.letter = s.branch and b.group_id = my_group()) as restaurant
     from v_shifts s where s.worker_id = $1 and s.kind = 'lent' order by s.day desc limit 50`, [workerId]);
  const lent = lentRows.map((r): RecordLent => ({ day: r.day, zone: r.zone, restaurant: r.restaurant, hours: paidHours(r), rate: r.rate }));
  // hours by month, up to today: every month in which she worked
  const shifts = await q<{ day: string; start_time: string; end_time: string; break_minutes: number; rate: number; kind: string }>(
    "select day::text as day, start_time, end_time, break_minutes, rate::float as rate, kind from v_shifts where worker_id = $1 and day <= $2", [workerId, today]);
  const months = [...new Set(shifts.map((s) => s.day.slice(0, 7)))].sort().reverse();
  const totals: RecordMonth[] = months.map((m) => { const x = monthSoFar(shifts, m, today); return { month: m, hours: x.hours, double: x.double }; }).filter((m) => m.hours > 0);
  return { offers, swaps, lent, months: totals };
}
