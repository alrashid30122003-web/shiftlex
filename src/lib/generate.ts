// Generating a week from the work patterns (the button "Generate from patterns" on the schedule, and the demo button
// that fills Eglė's Inbox). Shifts that already exist (or were removed) are left alone, so doing it twice is harmless.
import type { Query } from './db';
import { generateWeek as fromPatterns, type Pattern, type PatternWorker } from './rotation';
import { workersForWeek } from './archive';

export async function generateFromPatterns(q: Query, branchId: string, monday: string): Promise<{ added: number; without: number }> {
  const [branch] = await q('select break_rule, closed_on_holidays from branches where id = $1', [branchId]);
  const { workers, stillWorks } = await workersForWeek<PatternWorker>(q, branchId, monday);   // active, or leaving but not gone yet
  const patterns = await q<Pattern>('select id, name, weeks, days, anchor::text as anchor from patterns where branch_id = $1', [branchId]);
  const rows = fromPatterns(workers, patterns, monday, { breaks: branch.break_rule, closedOnHolidays: branch.closed_on_holidays }).filter(stillWorks);
  const added = await q(
    `insert into shifts (station_id, worker_id, day, start_time, end_time, rate, break_minutes)
     select * from unnest($1::uuid[], $2::uuid[], $3::date[], $4::time[], $5::time[], $6::numeric[], $7::smallint[])
     on conflict (station_id, day, worker_id) do nothing returning id`,
    [rows.map((r) => r.station_id), rows.map((r) => r.worker_id), rows.map((r) => r.day), rows.map((r) => r.start_time),
     rows.map((r) => r.end_time), rows.map((r) => r.rate), rows.map((r) => r.break_minutes)]);
  await q(`insert into schedule_weeks (branch_id, week_start, generated_at) values ($1, $2, app_now())
           on conflict (branch_id, week_start) do update set generated_at = excluded.generated_at`, [branchId, monday]);
  // days of a holiday that was approved before this week existed: paid → leave days, unpaid → taken out
  await q(`update shifts s set kind = case when h.paid then 'leave' else 'cancelled' end,
                           note = case when h.paid then 'Annual leave (request)' else 'Unpaid day off (request)' end
           from holiday_requests h
           where h.status = 'approved' and h.branch_id = $1 and s.worker_id = h.worker_id and s.kind = 'planned'
             and s.day between h.from_day and h.to_day and s.day between $2::date and $2::date + 6`, [branchId, monday]);
  return { added: added.length, without: workers.filter((w) => !w.pattern_id || !w.station_id).length };
}
