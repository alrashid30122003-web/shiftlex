// The demo button "Fill Eglė's Inbox with 5 example messages" (Sent messages page, demo mode only, demonstration
// restaurants only). Each message comes from really doing the thing, so its button works and the text-message log
// gets the matching entry:
//   1. a shift offer: Jonas (her pair partner) reports sick on one of his next days, Eglė is offered the shift;
//   2. next week's schedule is sent to the workers;
//   3. a holiday in the week after is asked for (as Eglė) and approved;
//   4. her hygiene certificate runs out in 30 days (the reminder is sent);
//   5. her next Saturday shift is changed for a busy day.
// Everything runs in the transaction of the person who pressed the button; for the two steps that belong to someone
// else (Eglė asks for the holiday, the system sends the reminder) the database is told who acts, as the website does.
import type { Query } from './db';
import { SYSTEM_USER, rankCandidates, sendOffer } from './cover';
import { getClock } from './clock';
import { addDays, isoDow, mondayOf } from './dates';
import { publishWeek } from './publish';
import { sendHoliday } from './holiday';
import { generateFromPatterns } from './generate';
import { breakMinutes } from './rotation';
import { checkWorker, type WorkShift } from './rules/rules';

export async function fillDemoInbox(q: Query, actor: { userId: string; role: 'manager' | 'gm' }): Promise<string[]> {
  const [ok] = await q<{ demo: boolean; demo_group: boolean }>(
    'select (select demo_now is not null from settings) as demo, coalesce((select is_demo from groups where id = my_group()), false) as demo_group');
  if (!ok?.demo || !ok.demo_group) throw new Error('Only in demo mode, for the demonstration restaurants.');
  const [egle] = await q<{ id: string; branch_id: string; user_id: string | null }>(
    "select w.id, w.branch_id, demo_user_of(w.id) as user_id from v_workers w where w.code = 'B-002'");
  const [jonas] = await q<{ id: string }>("select id from v_workers where code = 'B-001'");
  if (!egle || !jonas || !egle.user_id) throw new Error('Eglė (B-002) or Jonas (B-001) is not in this group.');
  const become = (id: string) => q("select set_config('app.user_id', $1, true)", [id]);
  const { today } = await getClock(q);
  const done: string[] = [];
  const tryStep = async (name: string, step: () => Promise<string>) => {
    await q(`savepoint demo_step`);
    try { done.push(await step()); await q('release savepoint demo_step'); } catch (e) {
      await q('rollback to savepoint demo_step'); await become(actor.userId); done.push(`${name}: not done (${(e as Error).message})`);
    }
  };

  // 1. a shift offer
  await tryStep('Offer', async () => {
    if ((await q("select 1 from offers where worker_id = $1 and status = 'pending'", [egle.id])).length) return 'Offer: Eglė already has one waiting.';
    const days = await q<{ id: string; day: string }>(
      `select s.id, s.day::text as day from v_shifts s where s.worker_id = $1 and s.kind = 'planned' and s.day > $2::date
         and not exists (select 1 from v_shifts e where e.worker_id = $3 and e.day = s.day) order by s.day limit 5`, [jonas.id, today, egle.id]);
    for (const d of days) {
      await q('savepoint demo_offer');
      const open = (await q<{ id: string }>('select report_sick($1) as id', [d.id]))[0].id;
      const [cover] = await q<{ id: string }>('select id from covers where open_shift_id = $1', [open]);
      const her = (await rankCandidates(q, cover.id)).find((c) => c.id === egle.id);
      if (her && !her.away && !her.cantWork && her.problems.length === 0) {
        await sendOffer(q, cover.id, egle.id, actor);
        await q('release savepoint demo_offer');
        return `Offer: Jonas is sick on ${d.day}; Eglė was offered the shift.`;
      }
      await q('rollback to savepoint demo_offer');
    }
    throw new Error('no day found on which Jonas works and Eglė may take his shift');
  });

  // 2. next week's schedule is sent
  const next = addDays(mondayOf(today), 7);
  await tryStep('Week sent', async () => {
    const [w] = await q<{ published: boolean; n: number }>(
      `select coalesce((select published_at is not null from schedule_weeks where branch_id = $1 and week_start = $2), false) as published,
              (select count(*)::int from shifts s join stations st on st.id = s.station_id where st.branch_id = $1 and s.day between $2::date and $2::date + 6) as n`,
      [egle.branch_id, next]);
    if (!w.n) await generateFromPatterns(q, egle.branch_id, next);
    if (!w.published) await publishWeek(q, actor.userId, egle.branch_id, next);
    else await q('select notify_week_sent($1, $2, $3)', [egle.branch_id, next, egle.id]);
    return `Week sent: the week of ${next} was sent to the workers.`;
  });

  // 3. a holiday in the week after, asked for by Eglė and approved
  await tryStep('Holiday', async () => {
    const week = addDays(next, 7);
    if (!(await q('select 1 from shifts s join stations st on st.id = s.station_id where st.branch_id = $1 and s.day between $2::date and $2::date + 6 limit 1', [egle.branch_id, week])).length) {
      await generateFromPatterns(q, egle.branch_id, week);
    }
    const mine = (await q<{ day: string }>("select day::text as day from shifts where worker_id = $1 and kind = 'planned' and day between $2::date and $2::date + 6 order by day", [egle.id, week])).map((r) => r.day);
    if (!mine.length) throw new Error(`Eglė has no shifts in the week of ${week}`);
    const from = mine.some((d) => d <= addDays(week, 3)) ? week : mine[0];
    const to = mine.some((d) => d <= addDays(week, 3)) ? addDays(week, 3) : mine[mine.length - 1];
    await become(egle.user_id!);
    await sendHoliday(q, egle.id, from, to, true);
    const [req] = await q<{ id: string }>("select id from holiday_requests where worker_id = $1 and from_day = $2 and status = 'waiting'", [egle.id, from]);
    await become(actor.userId);
    await q('select answer_holiday($1, true, null)', [req.id]);
    return `Holiday: Eglė asked for ${from} – ${to}; approved.`;
  });

  // 4. the hygiene certificate runs out in 30 days
  await tryStep('Certificate', async () => {
    await q("select add_worker_file($1, 'hygiene', null, null, null, $2::date)", [egle.id, addDays(today, 30)]);
    await become(SYSTEM_USER);
    await q('select send_paper_reminders()');
    await become(actor.userId);
    return 'Certificate: Eglė’s hygiene certificate runs out in 30 days; the reminder was sent.';
  });

  // 5. her next Saturday shift (in a week already sent) is changed for a busy day
  await tryStep('Saturday', async () => {
    const [sat] = await q<{ id: string; day: string; start_time: string; end_time: string }>(
      `select s.id, s.day::text as day, s.start_time, s.end_time from shifts s join stations st on st.id = s.station_id
       join schedule_weeks w on w.branch_id = st.branch_id and w.week_start = date_trunc('week', s.day)::date and w.published_at is not null
       where s.worker_id = $1 and s.kind = 'planned' and s.day >= $2 and extract(isodow from s.day) = 6 order by s.day limit 1`, [egle.id, today]);
    if (!sat || isoDow(sat.day) !== 6) throw new Error('Eglė has no Saturday shift in a week that was sent');
    const [b] = await q<{ break_rule: never }>('select break_rule from branches where id = $1', [egle.branch_id]);
    const around = await q<WorkShift>(
      `select id, worker_id, day::text as day, start_time, end_time, kind, rate, station_id, break_minutes from shifts
       where worker_id = $1 and kind <> 'cancelled' and day between $2::date - 7 and $2::date + 7`, [egle.id, sat.day]);
    for (const [start, end] of [['11:00', '23:00'], ['12:00', '23:00'], ['10:00', '23:00'], ['10:00', '21:00']]) {
      const brk = breakMinutes(b.break_rule, start, end);
      const after = around.map((s) => (s.id === sat.id ? { ...s, start_time: start, end_time: end, break_minutes: brk } : s));
      if (checkWorker(after, { from: addDays(sat.day, -6), to: addDays(sat.day, 6) }).some((v) => v.level === 'error')) continue;
      await q('update shifts set start_time = $2, end_time = $3, break_minutes = $4, note = $5 where id = $1',
        [sat.id, start, end, brk, 'Times changed: busy day, the restaurant stays open longer']);
      return `Saturday: Eglė’s shift on ${sat.day} is now ${start}–${end} (busy day).`;
    }
    throw new Error('every new time would break a work-time rule');
  });

  return done;
}
