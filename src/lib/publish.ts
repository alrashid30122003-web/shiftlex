// Publishing a week = sending it to the workers, with the time it was sent. On the screen it is called “Send to workers”.
// Art. 115(2): the schedule is announced at least 7 days before it starts; later it is only a warning, never blocked.
// A week can be published as soon as it has shifts — generated from the patterns or added by hand.
import type { Query } from './db';
import { addDays, isoWeek } from './dates';
import { checkPublish } from './rules/rules';
import { oneLine } from './rules/messages';

export async function publishWeek(q: Query, userId: string, branchId: string, monday: string): Promise<string> {
  const [week] = await q('select id, published_at from schedule_weeks where branch_id = $1 and week_start = $2', [branchId, monday]);
  if (week?.published_at) return 'This week was already sent to workers.';
  let weekId = week?.id;
  if (!weekId) {
    // a week filled only by hand has no row yet
    const [{ n }] = await q(`select count(*)::int as n from shifts s join stations st on st.id = s.station_id
                             where st.branch_id = $1 and s.day between $2 and $3 and s.kind <> 'cancelled'`, [branchId, monday, addDays(monday, 6)]);
    if (n === 0) return 'This week has no shifts yet. Generate it from the patterns or add shifts by hand first.';
    [{ id: weekId }] = await q('insert into schedule_weeks (branch_id, week_start, generated_at) values ($1, $2, app_now()) returning id', [branchId, monday]);
  }
  const [{ now }] = await q('update schedule_weeks set published_at = app_now(), published_by = $1 where id = $2 returning published_at as now', [userId, weekId]);
  // every worker of the restaurant who works that week gets a message (Inbox, and SMS unless switched off)
  await q('select notify_week_sent($1, $2, null)', [branchId, monday]);
  const late = checkPublish(now, monday);
  return late.length
    ? `Week ${isoWeek(monday)} is sent to workers. ${oneLine(late[0], isoWeek(monday))}`
    : `Week ${isoWeek(monday)} is sent to workers, at least 7 days before it starts — as the law asks.`;
}
