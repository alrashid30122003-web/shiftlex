// A worker who leaves is archived, never deleted — and it can be undone.
// Archive: the manager gives the last working day. Shifts after it are removed (kept as 'cancelled', with a note that
// remembers what they were), shifts up to it stay, a deadline for the 2-SD notice to Sodra is added, and the worker's
// code is never used again. Undo puts everything back.
// Everything runs as the logged-in manager, so the database's row-level security decides what they may touch.
import type { Query } from './db';
import { getClock } from './clock';
import { longDay } from './dates';

// The note on a shift that was removed because its worker was archived, e.g. "Removed: worker archived (was planned)".
const NOTE = 'Removed: worker archived';
// VERIFY: the 2-SD notice (the job, and so the social insurance, has ended) is due on the next working day after the
// last working day. Kept as one number so it is easy to correct.
export const SODRA_2SD_WORKING_DAYS = 1;

export type ArchiveResult = { ok: boolean; msg: string };

export async function archiveWorker(q: Query, workerId: string, lastDay: string): Promise<ArchiveResult> {
  const [w] = await q('select id, code, full_name, branch_id, status from v_workers where id = $1', [workerId]);
  if (!w) return { ok: false, msg: 'Worker not found.' };
  if (w.status === 'archived') return { ok: false, msg: `${w.full_name} is already archived.` };
  const { today } = await getClock(q);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastDay) || Number.isNaN(Date.parse(lastDay))) return { ok: false, msg: 'Choose the last working day.' };
  if (lastDay < today) return { ok: false, msg: `The last working day cannot be before today (${longDay(today)}). Hours already worked stay as they are.` };

  const [saved] = await q("update workers set status = 'archived', last_day = $2 where id = $1 returning id", [w.id, lastDay]);
  if (!saved) return { ok: false, msg: 'Worker not found.' };   // not this manager's worker
  const removed = await q(`update shifts set kind = 'cancelled', note = $3 || ' (was ' || kind || ')'
                           where worker_id = $1 and day > $2 and kind <> 'cancelled' returning id`, [w.id, lastDay, NOTE]);
  await q(`insert into deadlines (branch_id, worker_id, kind, due, about, created_at)
           values ($1, $2, '2-SD', add_working_days($3::date, $4), $5, app_now())`,
    [w.branch_id, w.id, lastDay, SODRA_2SD_WORKING_DAYS, `Tell Sodra the job has ended (2-SD notice) for ${w.full_name} (${w.code}), last working day ${longDay(lastDay)}`]);
  return { ok: true, msg: `${w.full_name} (${w.code}) archived · last day ${longDay(lastDay)} · ${removed.length} later shift${removed.length === 1 ? '' : 's'} removed.` };
}

export async function unarchiveWorker(q: Query, workerId: string): Promise<ArchiveResult> {
  const [w] = await q('select id, code, full_name, status from v_workers where id = $1', [workerId]);
  if (!w) return { ok: false, msg: 'Worker not found.' };
  if (w.status !== 'archived') return { ok: false, msg: `${w.full_name} is not archived.` };
  const [saved] = await q("update workers set status = 'active', last_day = null where id = $1 returning id", [w.id]);
  if (!saved) return { ok: false, msg: 'Worker not found.' };
  // the removed shifts come back as what they were
  const back = await q(`update shifts set kind = substring(note from '[(]was ([a-z]+)[)]$'), note = null
                        where worker_id = $1 and kind = 'cancelled' and note like $2 and note ~ '[(]was [a-z]+[)]$' returning id`, [w.id, NOTE + '%']);
  await q(`update deadlines set done_at = app_now(), about = about || ' — not needed: the archive was undone'
           where worker_id = $1 and kind = '2-SD' and done_at is null`, [w.id]);
  return { ok: true, msg: `${w.full_name} (${w.code}) is back on the team. ${back.length} shift${back.length === 1 ? ' was' : 's were'} put back.` };
}

// Who gets shifts when a week is generated: active workers, and archived ones up to their last working day.
export async function workersForWeek<T extends { id: string }>(q: Query, branchId: string, monday: string) {
  const workers = await q<T & { last_day: string | null }>(
    `select id, station_id, pattern_id, pattern_week, last_day::text as last_day from workers
     where branch_id = $1 and (status = 'active' or (status = 'archived' and last_day >= $2))`, [branchId, monday]);
  const last = new Map(workers.filter((w) => w.last_day).map((w) => [w.id, w.last_day!]));
  // keep a generated shift unless it is after its worker's last day
  const stillWorks = (shift: { worker_id: string; day: string }) => !last.has(shift.worker_id) || shift.day <= last.get(shift.worker_id)!;
  return { workers, stillWorks };
}
