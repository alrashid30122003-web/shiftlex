'use server';
// Buttons on the schedule page. Each runs on the server as the logged-in user, so row-level security still applies.
import { redirect } from 'next/navigation';
import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query, type Row } from '@/lib/db';
import { weekShifts, type RotaWorker } from '@/lib/rotation';
import { DEMO_TODAY, addDays, dayLabel, isoWeek, mondayOf } from '@/lib/dates';
import { checkChange, checkPublish, checkWorker, type WorkShift } from '@/lib/rules/rules';
import { SYSTEM_USER, approveOffer, runEscalation, sendNextOffer, sendOffer, type Actor } from '@/lib/cover';

type Week = { userId: string; monday: string; branchId: string; week: Row | undefined };

// Shared by all buttons: find the branch and week, do the work in one transaction, come back with a message.
// `after` runs in its own transaction once the work is saved (e.g. the automatic next step, done by the system).
// A message ending in |<shift id> opens that shift's cover panel.
async function onWeek(form: FormData, work: (q: Query, w: Week) => Promise<string>, after?: () => Promise<string | void>) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  const monday = mondayOf(String(form.get('week')));
  let msg: string;
  try {
    msg = await asUser(s.userId, async (q) => {
      const [branch] = await q('select id from branches where letter = $1', [letter]);
      const [week] = await q('select id, published_at from schedule_weeks where branch_id = $1 and week_start = $2', [branch.id, monday]);
      return work(q, { userId: s.userId, monday, branchId: branch.id, week });
    });
    if (after) msg += (await after()) ?? '';
  } catch (e) {
    msg = `Not saved: ${(e as Error).message}`;
  }
  const [text, cover] = msg.split('|');
  redirect(`/schedule?branch=${letter}&week=${monday}&msg=${encodeURIComponent(text)}${cover ? `&cover=${cover}` : ''}`);
}

// Creates the week's shifts from the 4/3 rotation. Shifts that already exist are left alone, so pressing twice is harmless.
export async function generateWeek(form: FormData) {
  await onWeek(form, async (q, { monday, branchId, week }) => {
    if (week?.published_at) return 'This week is already published. Changes now need a reason and 2 working days’ notice (Art. 115(2)).';
    const workers = await q<RotaWorker>("select id, station_id, pair_slot from workers where branch_id = $1 and status = 'active'", [branchId]);
    const rows = weekShifts(workers, monday);
    const added = await q(
      `insert into shifts (station_id, worker_id, day, rate)
       select * from unnest($1::uuid[], $2::uuid[], $3::date[], $4::numeric[])
       on conflict (station_id, day, worker_id) do nothing returning id`,
      [rows.map((r) => r.station_id), rows.map((r) => r.worker_id), rows.map((r) => r.day), rows.map((r) => r.rate)]);
    await q(`insert into schedule_weeks (branch_id, week_start, generated_at) values ($1, $2, app_now())
             on conflict (branch_id, week_start) do update set generated_at = excluded.generated_at`, [branchId, monday]);
    return `Week ${isoWeek(monday)} generated from the rotation: ${added.length} new shifts.`;
  });
}

// Announces the week to the workers with a timestamp. Art. 115(2): at least 7 days before the week starts.
export async function publishWeek(form: FormData) {
  await onWeek(form, async (q, { userId, monday, week }) => {
    if (!week) return 'Generate the week first.';
    if (week.published_at) return 'Already published.';
    const [{ now }] = await q('update schedule_weeks set published_at = app_now(), published_by = $1 where id = $2 returning published_at as now', [userId, week.id]);
    const late = checkPublish(now, monday);
    return late.length
      ? `Week ${isoWeek(monday)} published, but ${late[0].message}.`
      : `Week ${isoWeek(monday)} published at least 7 days before it starts (Art. 115(2)).`;
  });
}

// The shifts the rules engine needs around a day: everyone involved, a week before and after (rolling windows).
async function shiftsAround(q: Query, workerIds: string[], day: string) {
  return q<WorkShift>(
    `select id, worker_id, day, start_time, end_time, kind, rate, station_id from v_shifts
     where worker_id = any($1::uuid[]) and day between $2 and $3`, [workerIds, addDays(day, -7), addDays(day, 7)]);
}

// Checks a change before saving it: the rules engine for every worker involved (R1–R11) and R12 for published weeks.
// Returns the refusal message, or the R12 warnings to mention after saving.
function judge(after: WorkShift[], workerIds: string[], day: string, reason: string, published: boolean) {
  const around = { from: addDays(day, -6), to: addDays(day, 6) };
  const errors = workerIds.flatMap((w) => checkWorker(after.filter((s) => s.worker_id === w), around)).filter((v) => v.level === 'error');
  const change = checkChange(DEMO_TODAY, day, reason, published);
  const refuse = [...errors, ...change.filter((v) => v.level === 'error')];
  return { refuse: refuse.length ? `Not moved — ${refuse.map((v) => `${v.rule}: ${v.message}`).join('; ')}` : null,
           warn: change.filter((v) => v.level === 'warning').map((v) => ` ⚠ R12: ${v.message}.`).join('') };
}

// Move one shift to worker `to` — only if the rules engine says it is lawful. (`to` is bound to the button.)
export async function moveShift(to: string, form: FormData) {
  const shiftId = String(form.get('shift')), reason = String(form.get('reason') ?? '').trim();
  await onWeek(form, async (q, { week }) => {
    const [shift] = await q("select id, worker_id, worker, day from v_shifts where id = $1 and kind = 'planned'", [shiftId]);
    const [target] = await q('select full_name, code from v_workers where id = $1', [to]);
    if (!shift || !target) return 'Shift or worker not found.';
    if (shift.day < DEMO_TODAY) return 'Shifts in the past cannot be moved.';
    const around = await shiftsAround(q, [shift.worker_id, to], shift.day);
    if (around.some((s) => s.worker_id === to && (s.kind === 'sick' || s.kind === 'leave') && (s.day === shift.day || s.day === addDays(shift.day, -1)))) {
      return `${target.full_name} is sick or on leave around this day.`;
    }
    const after = around.map((s) => (s.id === shiftId ? { ...s, worker_id: to } : s));
    const { refuse, warn } = judge(after, [to], shift.day, reason, !!week?.published_at);
    if (refuse) return refuse;
    await q('update shifts set worker_id = $1, note = $2 where id = $3', [to, `Moved from ${shift.worker}${reason ? ': ' + reason : ''}`, shiftId]);
    return `${dayLabel(shift.day)}: shift moved from ${shift.worker} to ${target.full_name}. All rules pass.${warn}`;
  });
}

// Swap: the receiver takes the shift and gives one of their own shifts back. Both workers must pass every rule.
export async function swapShifts(to: string, giveId: string, form: FormData) {
  const shiftId = String(form.get('shift')), reason = String(form.get('reason') ?? '').trim();
  await onWeek(form, async (q, { week }) => {
    const [shift] = await q("select id, worker_id, worker, day from v_shifts where id = $1 and kind = 'planned'", [shiftId]);
    const [give] = await q("select id, worker_id, worker, day from v_shifts where id = $1 and kind = 'planned' and worker_id = $2", [giveId, to]);
    if (!shift || !give) return 'Shift not found.';
    if (shift.day < DEMO_TODAY || give.day < DEMO_TODAY) return 'Shifts in the past cannot be moved.';
    const after = (await shiftsAround(q, [shift.worker_id, to], shift.day))
      .map((s) => (s.id === shift.id ? { ...s, worker_id: to } : s.id === give.id ? { ...s, worker_id: shift.worker_id } : s));
    const first = judge(after, [to, shift.worker_id], shift.day, reason, !!week?.published_at);
    const second = judge(after, [to, shift.worker_id], give.day, reason, !!week?.published_at);
    if (first.refuse || second.refuse) return (first.refuse ?? second.refuse)!;
    const note = (from: string) => `Swapped with ${from}${reason ? ': ' + reason : ''}`;
    await q('update shifts set worker_id = $1, note = $2 where id = $3', [to, note(shift.worker), shift.id]);
    await q('update shifts set worker_id = $1, note = $2 where id = $3', [shift.worker_id, note(give.worker), give.id]);
    return `Swap saved: ${give.worker} works ${dayLabel(shift.day)}, ${shift.worker} works ${dayLabel(give.day)}. All rules pass.${first.warn}${second.warn}`;
  });
}

// ---------- step 4: sick reports, cover offers, lending approval, demo clock ----------

// A manager records a sick call for a worker (the same database action a worker uses on their phone).
export async function markSick(form: FormData) {
  await onWeek(form, async (q) => {
    const [{ open }] = await q('select report_sick($1) as open', [String(form.get('shift'))]);
    return `Marked sick. The shift is open — find a cover below.|${open}`;
  });
}

// Offer the open shift to one candidate (bound to the button).
export async function offerCover(coverId: string, workerId: string, form: FormData) {
  const s = await requireRole('manager', 'gm');
  await onWeek(form, async (q) => {
    const msg = await sendOffer(q, coverId, workerId, { userId: s.userId, role: s.role as Actor['role'] });
    const [c] = await q('select open_shift_id from covers where id = $1', [coverId]);
    return `${msg}|${c.open_shift_id}`; // keep the cover panel open
  });
}

// The other branch's manager approves or refuses lending their worker. Refused → the next candidate in that branch.
export async function answerLending(offerId: string, approve: boolean, form: FormData) {
  const s = await requireRole('manager', 'gm');
  let coverId = '';
  await onWeek(form, async (q) => {
    const r = await approveOffer(q, offerId, approve, { userId: s.userId, role: s.role as Actor['role'] });
    coverId = r.coverId;
    return r.msg;
  }, async () => { if (!approve && coverId) await asUser(SYSTEM_USER, (q) => sendNextOffer(q, coverId, { userId: SYSTEM_USER, role: 'gm' })); });
}

// Demo clock: move time forward, then let the escalation job do whatever is now due.
export async function moveClock(minutes: number, form: FormData) {
  await onWeek(form, async (q) => {
    const [{ t }] = await q(`update settings set demo_now = demo_now + make_interval(mins => $1)
                             returning to_char(demo_now at time zone 'Europe/Vilnius', 'Dy DD Mon HH24:MI') as t`, [minutes]);
    return `Clock is now ${t}.`;
  }, async () => {
    const done = await asUser(SYSTEM_USER, (q) => runEscalation(q));
    return done.length ? ` Automatic: ${done.join(' · ')}`.replace(/\.?$/, '.') : ' Nothing automatic was due.';
  });
}
