'use server';
// Buttons on the schedule page. Each runs on the server as the logged-in user, so row-level security still applies.
import { redirect } from 'next/navigation';
import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query, type Row } from '@/lib/db';
import { breakMinutes, generateWeek as fromPatterns, type Pattern, type PatternWorker } from '@/lib/rotation';
import { getClock, setClockMode as switchClock } from '@/lib/clock';
import { HOLIDAYS, addDays, dayLabel, isoWeek, mondayOf } from '@/lib/dates';
import { checkChange, checkWorker, type WorkShift } from '@/lib/rules/rules';
import { oneLine } from '@/lib/rules/messages';
import { publishWeek as publish } from '@/lib/publish';
import { workersForWeek } from '@/lib/archive';
import { daysInRange, mondayReminder, removeBusyDays, saveBusyDays } from '@/lib/busy';
import { addMakeup, approveLeave, refuseLeave } from '@/lib/leave';
import { paperReminders } from '@/lib/papers';
import { certificateFor, swapProblems, SWAP_COLUMNS, type SwapRow } from '@/lib/requests';
import { SYSTEM_USER, approveOffer, runEscalation, sendNextOffer, sendOffer, type Actor } from '@/lib/cover';

type Week = { userId: string; monday: string; branchId: string; week: Row | undefined; today: string };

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
      return work(q, { userId: s.userId, monday, branchId: branch.id, week, today: (await getClock(q)).today });
    });
    if (after) msg += (await after()) ?? '';
  } catch (e) {
    msg = `Not saved: ${(e as Error).message}`;
  }
  const [text, cover] = msg.split('|');
  redirect(`/schedule?branch=${letter}&week=${monday}&msg=${encodeURIComponent(text)}${cover ? `&cover=${cover}#cover` : ''}`);
}

// Creates the week's shifts from each worker's pattern. Shifts that already exist (or were removed) are left alone,
// so pressing twice is harmless and changes made by hand stay.
export async function generateWeek(form: FormData) {
  await onWeek(form, async (q, { monday, branchId, week }) => {
    if (week?.published_at) return 'This week was already sent to workers. To change it now, click a shift and give a reason.';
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
    // days of a holiday that was approved before this week existed become leave days at once
    await q(`update shifts s set kind = case when h.paid then 'leave' else 'cancelled' end,
                             note = case when h.paid then 'Annual leave (request)' else 'Unpaid day off (request)' end
             from holiday_requests h
             where h.status = 'approved' and h.branch_id = $1 and s.worker_id = h.worker_id and s.kind = 'planned'
               and s.day between h.from_day and h.to_day and s.day between $2::date and $2::date + 6`, [branchId, monday]);
    const without = workers.filter((w) => !w.pattern_id || !w.station_id).length;
    return `Week ${isoWeek(monday)} generated from the work patterns: ${added.length} new shifts.${without ? ` ${without} worker(s) have no station or pattern yet (Staff page).` : ''}`;
  });
}

// Announces the week to the workers with a timestamp. Art. 115(2): at least 7 days before the week starts.
export async function publishWeek(form: FormData) {
  await onWeek(form, (q, { userId, monday, branchId }) => publish(q, userId, branchId, monday));
}

// The shifts the rules engine needs around a day: everyone involved, a week before and after (rolling windows).
async function shiftsAround(q: Query, workerIds: string[], day: string) {
  return q<WorkShift>(
    `select id, worker_id, day, start_time, end_time, kind, rate, station_id, break_minutes from v_shifts
     where worker_id = any($1::uuid[]) and day between $2 and $3`, [workerIds, addDays(day, -7), addDays(day, 7)]);
}

// Checks a change before saving it: the rules engine for every worker involved (R1–R11) and R12 for published weeks.
// Returns the refusal message, or the R12 warnings to mention after saving.
function judge(today: string, after: WorkShift[], workerIds: string[], day: string, reason: string, published: boolean) {
  const around = { from: addDays(day, -6), to: addDays(day, 6) };
  const errors = workerIds.flatMap((w) => checkWorker(after.filter((s) => s.worker_id === w), around)).filter((v) => v.level === 'error');
  const change = checkChange(today, day, reason, published);
  const refuse = [...errors, ...change.filter((v) => v.level === 'error')];
  return { refuse: refuse.length ? `Not moved. ${refuse.map((v) => oneLine(v)).join(' ')}` : null,
           warn: change.filter((v) => v.level === 'warning').map((v) => ` Note: ${oneLine(v)}`).join('') };
}

// Move one shift to worker `to` — only if the rules engine says it is lawful. (`to` is bound to the button.)
export async function moveShift(to: string, form: FormData) {
  const shiftId = String(form.get('shift')), reason = String(form.get('reason') ?? '').trim();
  await onWeek(form, async (q, { week, today }) => {
    const [shift] = await q("select id, worker_id, worker, day from v_shifts where id = $1 and kind = 'planned'", [shiftId]);
    const [target] = await q('select full_name, code from v_workers where id = $1', [to]);
    if (!shift || !target) return 'Shift or worker not found.';
    if (shift.day < today) return 'Shifts in the past cannot be moved.';
    const around = await shiftsAround(q, [shift.worker_id, to], shift.day);
    if (around.some((s) => s.worker_id === to && (s.kind === 'sick' || s.kind === 'leave') && (s.day === shift.day || s.day === addDays(shift.day, -1)))) {
      return `${target.full_name} is sick or on leave around this day.`;
    }
    const after = around.map((s) => (s.id === shiftId ? { ...s, worker_id: to } : s));
    const { refuse, warn } = judge(today, after, [to], shift.day, reason, !!week?.published_at);
    if (refuse) return refuse;
    await q('update shifts set worker_id = $1, note = $2 where id = $3', [to, `Moved from ${shift.worker}${reason ? ': ' + reason : ''}`, shiftId]);
    return `${dayLabel(shift.day)}: shift moved from ${shift.worker} to ${target.full_name}. It follows all rules.${warn}`;
  });
}

// Swap: the receiver takes the shift and gives one of their own shifts back. Both workers must pass every rule.
export async function swapShifts(to: string, giveId: string, form: FormData) {
  const shiftId = String(form.get('shift')), reason = String(form.get('reason') ?? '').trim();
  await onWeek(form, async (q, { week, today }) => {
    const [shift] = await q("select id, worker_id, worker, day from v_shifts where id = $1 and kind = 'planned'", [shiftId]);
    const [give] = await q("select id, worker_id, worker, day from v_shifts where id = $1 and kind = 'planned' and worker_id = $2", [giveId, to]);
    if (!shift || !give) return 'Shift not found.';
    if (shift.day < today || give.day < today) return 'Shifts in the past cannot be moved.';
    const after = (await shiftsAround(q, [shift.worker_id, to], shift.day))
      .map((s) => (s.id === shift.id ? { ...s, worker_id: to } : s.id === give.id ? { ...s, worker_id: shift.worker_id } : s));
    const first = judge(today, after, [to, shift.worker_id], shift.day, reason, !!week?.published_at);
    const second = judge(today, after, [to, shift.worker_id], give.day, reason, !!week?.published_at);
    if (first.refuse || second.refuse) return (first.refuse ?? second.refuse)!;
    const note = (from: string) => `Swapped with ${from}${reason ? ': ' + reason : ''}`;
    await q('update shifts set worker_id = $1, note = $2 where id = $3', [to, note(shift.worker), shift.id]);
    await q('update shifts set worker_id = $1, note = $2 where id = $3', [shift.worker_id, note(give.worker), give.id]);
    return `Swap saved: ${give.worker} works ${dayLabel(shift.day)}, ${shift.worker} works ${dayLabel(give.day)}. It follows all rules.${first.warn}${second.warn}`;
  });
}

// ---------- step 4: sick reports, cover offers, lending approval, demo clock ----------

// A manager records a sick call for a worker (the same database action a worker uses on their phone).
export async function markSick(form: FormData) {
  await onWeek(form, async (q) => {
    const [{ open }] = await q('select report_sick($1) as open', [String(form.get('shift'))]);
    return `Marked sick. Nobody is on this shift yet — find a replacement below.|${open}`;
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

// Demo clock: move time forward, then let the escalation job do whatever is now due. (Demo mode only.)
export async function moveClock(minutes: number, form: FormData) {
  await onWeek(form, async (q) => {
    const [moved] = await q(`update settings set demo_now = demo_now + make_interval(mins => $1) where demo_now is not null
                             returning to_char(demo_now at time zone 'Europe/Vilnius', 'Dy DD Mon HH24:MI') as t`, [minutes]);
    return moved ? `Clock is now ${moved.t}.` : 'The site uses the real clock, so it cannot be moved. Switch to demo mode first.';
  }, async () => {
    const done = await asUser(SYSTEM_USER, async (q) => [...await runEscalation(q), ...await mondayReminder(q), ...await paperReminders(q)]);
    return done.length ? ` Automatic: ${done.join(' · ')}`.replace(/\.?$/, '.') : ' Nothing automatic was due.';
  });
}

// Real date ↔ demo mode (the clock bar on the schedule). Afterwards the schedule opens on the week of "today".
export async function setClockMode(real: boolean, form: FormData) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  let msg: string;
  try {
    const c = await asUser(s.userId, (q) => switchClock(q, real));
    msg = c.demo
      ? `Demo mode is on: the site pretends it is ${c.label}. The demo story is in week 44.`
      : `The site now uses the real clock: today is ${c.label}. Earlier weeks stay in the schedule as past weeks.`;
  } catch (e) {
    msg = `Not changed: ${(e as Error).message}`;
  }
  redirect(`/schedule?branch=${letter}&msg=${encodeURIComponent(msg)}`);
}

// A holiday request: yes (the worker's planned shifts between the dates become leave days) or no with a reason.
// The database checks that the request belongs to this manager's restaurant and writes to the worker.
export async function answerHoliday(requestId: string, yes: boolean, form: FormData) {
  await onWeek(form, async (q) =>
    (await q<{ r: string }>('select answer_holiday($1, $2, $3) as r', [requestId, yes, String(form.get(`holiday_reason_${requestId}`) ?? '')]))[0].r);
}

// A swap both workers agreed to: the rules are checked again just before (the schedule may have changed since).
export async function answerSwapRequest(requestId: string, yes: boolean, form: FormData) {
  await onWeek(form, async (q) => {
    if (yes) {
      const [r] = await q<SwapRow>(`select ${SWAP_COLUMNS} from swap_requests where id = $1`, [requestId]);
      const problem = r ? await swapProblems(q, r) : null;
      if (problem) return `Not approved: the swap breaks a rule now. ${problem}`;
    }
    return (await q<{ r: string }>('select answer_swap($1, $2, $3) as r', [requestId, yes, String(form.get(`req_reason_${requestId}`) ?? '')]))[0].r;
  });
}

// Days someone can't work: yes (shown on the schedule, and they are not offered shifts then) or no with a reason.
export async function answerDays(requestId: string, yes: boolean, form: FormData) {
  await onWeek(form, async (q) =>
    (await q<{ r: string }>('select answer_unavailable($1, $2, $3) as r', [requestId, yes, String(form.get(`req_reason_${requestId}`) ?? '')]))[0].r);
}

// A work certificate (made here as a PDF) or a change of phone / bank account / address: confirmed, or no with a reason.
export async function answerData(requestId: string, yes: boolean, form: FormData) {
  const s = await requireRole('manager', 'gm');
  await onWeek(form, async (q) => {
    const [d] = await q<{ kind: string }>('select kind from data_requests where id = $1', [requestId]);
    const cert = yes && d?.kind === 'certificate' ? await certificateFor(q, requestId, s.fullName) : null;
    return (await q<{ r: string }>('select answer_data($1, $2, $3, $4, $5) as r',
      [requestId, yes, String(form.get(`req_reason_${requestId}`) ?? ''), cert?.filename ?? null, cert?.file ?? null]))[0].r;
  });
}

// ---------- changing single days by hand ----------
const time = (v: FormDataEntryValue | null) => (/^\d{2}:\d{2}$/.test(String(v ?? '')) ? String(v) : '');
const branchBreaks = async (q: Query, branchId: string) => (await q('select break_rule from branches where id = $1', [branchId]))[0].break_rule;

// Add a shift for one person on one day (bound to the button: the worker and the day). Checked like a move.
export async function addShift(workerId: string, day: string, form: FormData) {
  const start = time(form.get('start')), end = time(form.get('end')), stationId = String(form.get('station') ?? '');
  const reason = String(form.get('reason') ?? '').trim();
  await onWeek(form, async (q, { week, branchId, today }) => {
    const [w] = await q('select full_name from v_workers where id = $1', [workerId]);
    if (!w || !stationId) return 'Worker or station not found.';
    if (!start || !end) return 'Give a start and an end time.';
    if (day < today) return 'Days in the past cannot be changed.';
    const breaks = breakMinutes(await branchBreaks(q, branchId), start, end);
    const rate = HOLIDAYS.has(day) ? 2 : 1;
    const around = await shiftsAround(q, [workerId], day);
    const added: WorkShift = { id: 'new', worker_id: workerId, day, start_time: start, end_time: end, kind: 'planned', rate, station_id: stationId, break_minutes: breaks };
    const { refuse, warn } = judge(today, [...around, added], [workerId], day, reason, !!week?.published_at);
    if (refuse) return refuse.replace('Not moved', 'Not added');
    const note = `Added by hand${reason ? ': ' + reason : ''}`;
    // a shift removed earlier on the same station and day comes back instead of a second row
    const [back] = await q(`update shifts set kind = 'planned', start_time = $4, end_time = $5, rate = $6, break_minutes = $7, note = $8
                            where station_id = $1 and day = $2 and worker_id = $3 and kind = 'cancelled' returning id`,
      [stationId, day, workerId, start, end, rate, breaks, note]);
    if (!back) {
      await q(`insert into shifts (station_id, worker_id, day, start_time, end_time, rate, break_minutes, note) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [stationId, workerId, day, start, end, rate, breaks, note]);
    }
    // a week that is being built by hand becomes a draft (so it can be published)
    await q(`insert into schedule_weeks (branch_id, week_start, generated_at) values ($1, $2, app_now())
             on conflict (branch_id, week_start) do nothing`, [branchId, mondayOf(day)]);
    return `${dayLabel(day)}: shift ${start}–${end} added for ${w.full_name}. It follows all rules.${warn}`;
  });
}

// Change the times of one shift (checked again), take it away (kept as cancelled: nobody deletes), or make it a leave day.
export async function changeShift(action: 'times' | 'remove' | 'leave', form: FormData) {
  const shiftId = String(form.get('shift')), reason = String(form.get('reason') ?? '').trim();
  const start = time(form.get('start')), end = time(form.get('end'));
  await onWeek(form, async (q, { week, branchId, today }) => {
    const [shift] = await q("select id, worker_id, worker, day, start_time, end_time, kind from v_shifts where id = $1 and kind in ('planned', 'leave')", [shiftId]);
    if (!shift) return 'Shift not found.';
    if (shift.day < today) return 'Shifts in the past cannot be changed.';
    if (shift.kind === 'leave' && action !== 'remove') return 'This day is a leave day. Take the leave away first, then add a shift.';
    const change = checkChange(today, shift.day, reason, !!week?.published_at);
    if (change.some((v) => v.level === 'error')) return `Not changed. ${change.filter((v) => v.level === 'error').map((v) => oneLine(v)).join(' ')}`;
    const warn = change.filter((v) => v.level === 'warning').map((v) => ` Note: ${oneLine(v)}`).join('');
    const why = reason ? ': ' + reason : '';
    if (action === 'remove') {
      await q("update shifts set kind = 'cancelled', note = $2 where id = $1", [shiftId, `${shift.kind === 'leave' ? 'Leave taken away' : 'Removed by hand'}${why}`]);
      if (shift.kind === 'leave') return `${dayLabel(shift.day)}: ${shift.worker}'s leave taken away — a day off again (kept in the history).${warn}`;
      return `${dayLabel(shift.day)}: ${shift.worker}'s shift removed (kept in the history).${warn}`;
    }
    if (action === 'leave') {
      await q("update shifts set kind = 'leave', note = $2 where id = $1", [shiftId, `Leave${why}`]);
      return `${dayLabel(shift.day)}: ${shift.worker} is on leave. The day still needs someone if the station is short.${warn}`;
    }
    if (!start || !end) return 'Give a start and an end time.';
    const breaks = breakMinutes(await branchBreaks(q, branchId), start, end);
    const after = (await shiftsAround(q, [shift.worker_id], shift.day))
      .map((s) => (s.id === shiftId ? { ...s, start_time: start, end_time: end, break_minutes: breaks } : s));
    const { refuse } = judge(today, after, [shift.worker_id], shift.day, reason, !!week?.published_at);
    if (refuse) return refuse.replace('Not moved', 'Not changed');
    await q('update shifts set start_time = $2, end_time = $3, break_minutes = $4, note = $5 where id = $1', [shiftId, start, end, breaks, `Times changed${why}`]);
    return `${dayLabel(shift.day)}: ${shift.worker} now works ${start}–${end}. It follows all rules.${warn}`;
  });
}

// ---------- busy days: more people needed than usual ----------
const busyNeeds = (form: FormData) => Object.fromEntries([...form.entries()].filter(([k]) => k.startsWith('need_')).map(([k, v]) => [k.slice(5), String(v)]));

// Save one set of numbers and one note for every day from the first to the last busy day.
export async function saveBusy(form: FormData) {
  await onWeek(form, async (q, { userId, branchId }) =>
    (await saveBusyDays(q, userId, branchId, String(form.get('from')), String(form.get('to')), busyNeeds(form), String(form.get('note') ?? ''))).msg);
}

// "Copy from last busy day": open the form again for the typed days, filled in with the last busy day's numbers and note.
export async function copyBusy(form: FormData) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  const from = String(form.get('from')), to = String(form.get('to'));
  const range = daysInRange(from, to) ? `${from}_${to}` : String(form.get('range'));
  redirect(`/schedule?branch=${letter}&week=${mondayOf(String(form.get('week')))}&busy=${range}&copy=1`);
}

// Back to normal days.
export async function removeBusy(form: FormData) {
  await onWeek(form, async (q, { branchId }) => (await removeBusyDays(q, branchId, String(form.get('from')), String(form.get('to')))).msg);
}

// ---------- leave early / come late: the manager's three answers ----------
// Yes: `takerId` takes over the remaining hours (they get an offer), or null = nobody takes over.
export async function answerLeave(requestId: string, takerId: string | null, form: FormData) {
  const s = await requireRole('manager', 'gm');
  await onWeek(form, async (q) => (await approveLeave(q, { userId: s.userId, role: s.role as Actor['role'] }, requestId, takerId)).msg);
}

// No, with the short comment typed next to the button.
export async function sayNoLeave(requestId: string, form: FormData) {
  const s = await requireRole('manager', 'gm');
  await onWeek(form, async (q) => (await refuseLeave(q, { userId: s.userId, role: s.role as Actor['role'] }, requestId, String(form.get(`comment_${requestId}`) ?? ''))).msg);
}

// "Still owes 5 hours — pick a day": add the extra shift from the reminder.
export async function makeUp(requestId: string, form: FormData) {
  await onWeek(form, async (q) => (await addMakeup(q, requestId, String(form.get('day')), String(form.get('start')))).msg);
}

