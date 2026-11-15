export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query } from '@/lib/db';
import { Header } from '@/components/Header';
import { ScheduleGrid, flags, type Shift, type Station, type Worker } from '@/components/ScheduleGrid';
import { MovePanel } from '@/components/MovePanel';
import { CoverPanel } from '@/components/CoverPanel';
import { Help } from '@/components/Help';
import { Guide } from '@/components/Guide';
import { RuleCards } from '@/components/RuleCard';
import { loadCover, rankCandidates } from '@/lib/cover';
import { getClock } from '@/lib/clock';
import { timerEnabled } from '@/lib/ticker';
import { addDays, dayLabel, isoWeek, longDay, mondayOf, weekDays, weekRange } from '@/lib/dates';
import { W, pay, plain } from '@/lib/words';
import { checkAll, checkPublish, type WorkShift } from '@/lib/rules/rules';
import { addShift, answerLending, generateWeek, moveClock, publishWeek, setClockMode } from './actions';

const when = (t: Date) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// Everything the cover panel shows for one open shift.
async function coverData(q: Query, openShiftId: string) {
  const [c] = await q('select id, sick_shift_id from covers where open_shift_id = $1', [openShiftId]);
  if (!c) return null;
  return {
    cover: await loadCover(q, c.id),
    candidates: await rankCandidates(q, c.id),
    offers: await q('select o.*, w.full_name, w.branch from offers o join v_workers w on w.id = o.worker_id where o.cover_id = $1 order by o.created_at', [c.id]),
    events: await q('select * from cover_events where cover_id = $1 order by id', [c.id]),
    deadline: (await q(`select * from deadlines where kind = 'NP-SD2' and worker_id = (select worker_id from shifts where id = $1)
                        order by created_at desc limit 1`, [c.sick_shift_id]))[0],
  };
}

// Manager: own branch only (the database refuses anything else). General manager: ?branch=A|B|C.
// Any week: ?week=YYYY-MM-DD (its Monday). Default = the week of today (in demo mode: the demo story's week 44).
export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ branch?: string; week?: string; msg?: string; move?: string; cover?: string; add?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const data = await asUser(s.userId, async (q) => {
    const clock = await getClock(q);
    const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(params.week ?? '') ? params.week! : clock.today);
    const days = weekDays(monday);
    const [branch] = await q(`select b.id, b.name, c.name as company, to_char(b.open_time, 'HH24:MI') as open_time, to_char(b.close_time, 'HH24:MI') as close_time
                              from branches b join companies c on c.id = b.company_id where b.letter = $1`, [letter]);
    if (!branch) return null;
    return {
      clock, monday, days, branch,
      stations: await q<Station>('select id, code, name, sort, headcount from stations where branch_id = $1', [branch.id]),
      workers: await q<Worker>("select id, code, full_name, station_id, pattern, pattern_week from v_workers where branch_id = $1 and status = 'active'", [branch.id]),
      shifts: await q<Shift>('select * from v_shifts where branch = $1 and day between $2 and $3', [letter, days[0], days[6]]),
      // for the rules engine: this branch's workers a week before and after too (rolling 7-day windows cross weeks)
      checkShifts: await q<WorkShift>(
        `select id, worker_id, day, start_time, end_time, kind, rate, station_id, break_minutes from v_shifts
         where worker_id in (select id from workers where branch_id = $1) and day between $2 and $3`, [branch.id, addDays(days[0], -7), addDays(days[6], 7)]),
      week: (await q('select generated_at, published_at from schedule_weeks where branch_id = $1 and week_start = $2', [branch.id, monday]))[0],
      // lending requests for MY workers, waiting for my approval
      approvals: await q(`select o.id, o.zone, o.day, o.rate, w.full_name, w.code from offers o join v_workers w on w.id = o.worker_id
                          where o.status = 'awaiting_approval' and w.branch_id = $1`, [branch.id]),
      // "while you were away": what the system did by itself in this branch during the last 12 hours
      away: await q(`select e.id, e.at, e.what from cover_events e join covers c on c.id = e.cover_id
                     where c.branch_id = $1 and e.automatic and e.at > app_now() - interval '12 hours' order by e.id desc limit 8`, [branch.id]),
      cover: params.cover ? await coverData(q, params.cover) : null,
    };
  });
  if (!data) return <p className="p-8">Branch not found.</p>;
  const { clock, monday, days, branch, stations, workers: own, shifts, checkShifts, week, approvals, away, cover } = data;
  const today = clock.today;
  // people with a shift here who are not active workers of this branch: lent in from another branch, or archived since
  const workers = [...own, ...shifts.filter((x) => x.worker_id && !own.some((w) => w.id === x.worker_id))
    .map((x) => ({ id: x.worker_id!, code: x.worker_code!, full_name: x.worker!, station_id: x.station_id,
      tag: x.worker_code!.startsWith(letter) ? 'Archived' : `Lent from ${x.worker_code![0]}` }))
    .filter((w, i, all) => all.findIndex((v) => v.id === w.id) === i)];
  const violations = [...checkAll(checkShifts, { from: days[0], to: days[6] }), ...(week?.published_at ? checkPublish(week.published_at, monday) : [])];
  const errors = violations.filter((v) => v.level === 'error');
  // every station needs `headcount` people every day: days with fewer (an open shift waiting for cover counts as covered)
  const planned = (st: Station, d: string) => shifts.filter((x) => x.station_id === st.id && x.day === d && x.kind !== 'sick' && x.kind !== 'leave').length;
  const gaps = shifts.length === 0 ? [] : stations
    .map((st) => ({ st, days: days.filter((d) => planned(st, d) < (st.headcount ?? 1)) }))
    .filter((g) => g.days.length > 0);
  const gapDays = gaps.reduce((n, g) => n + g.days.length, 0);
  // adding a shift by hand: ?add=<worker id>_<day>, only for a day from today on where that person has nothing yet
  const [addWorker, addDay] = (params.add ?? '').split('_');
  const adding = workers.find((w) => w.id === addWorker && w.station_id) && days.includes(addDay) && addDay >= today
    && !shifts.some((x) => x.worker_id === addWorker && x.day === addDay) ? { worker: workers.find((w) => w.id === addWorker)!, day: addDay } : null;
  const who = (id: string | null) => workers.find((w) => w.id === id);
  const moving = shifts.find((x) => x.id === params.move && x.worker_id && (x.kind === 'planned' || x.kind === 'leave') && x.day >= today);
  const open = shifts.filter((x) => x.worker_id === null).length;
  const sick = shifts.filter((x) => x.kind === 'sick').length;
  const link = (m: string) => `/schedule?branch=${letter}&week=${m}`;

  return (
    <>
      <Header session={s} current="/schedule" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8">
        <Guide role={s.role === 'gm' ? 'gm' : 'manager'} />
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[13px] font-medium text-[#4B5A53]">Week {isoWeek(monday)} · {weekRange(monday)} · {branch.name} · {branch.company}</div>
            <div className="flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">Schedule</h1><Help topic="schedule" /></div>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            {week?.published_at
              ? <span className="rounded-full bg-[#D7EEDF] px-3 py-1.5 font-semibold text-[#1D6B3E]">{W.Sent} {when(week.published_at)}</span>
              : <span className="rounded-full bg-[#EEF1EF] px-3 py-1.5 font-semibold text-[#4B5A53]">{week?.generated_at || shifts.length > 0 ? `Draft · ${W.notSent}` : 'Empty week'}</span>}
            {shifts.length > 0 && (open > 0 || gapDays === 0) && <span className={`rounded-full px-3 py-1.5 font-semibold ${open ? 'bg-[#FDECE8] text-[#8F2414]' : 'bg-[#D7EEDF] text-[#1D6B3E]'}`}>{open ? `${open} shift${open > 1 ? 's' : ''} with nobody yet` : 'Every shift has someone'}</span>}
            {gapDays > 0 && <span className="rounded-full bg-[#FDECE8] px-3 py-1.5 font-semibold text-[#8F2414]">{gapDays} gap{gapDays > 1 ? 's' : ''}: too few people planned</span>}
            {sick > 0 && <span className="rounded-full bg-[#FFF1D6] px-3 py-1.5 font-semibold text-[#7A4B00]">{sick} sick</span>}
          </div>
        </div>

        {params.msg && <p className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(params.msg)}</p>}

        <form className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[#C9D3CE] bg-white px-3 py-2 text-sm">
          <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
          {clock.demo ? (
            <>
              <span><b>Demo mode</b> · pretend today is {longDay(today)}, {clock.label.slice(-5)} ·</span>
              <button formAction={setClockMode.bind(null, true)} className="rounded-md bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white">Switch to real time</button>
              <Help topic="clock" />
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#4B5A53]">Move the pretend clock:</span>
                {([[30, '+30 min'], [60, '+1 h'], [360, '+6 h'], [1440, '+1 day']] as const).map(([m, label]) => (
                  <button key={label} formAction={moveClock.bind(null, m)} className="rounded-md border border-[#C9D3CE] px-2.5 py-1 text-xs font-semibold hover:border-[#0B6B5E]">{label}</button>
                ))}
              </span>
            </>
          ) : (
            <>
              <span><b>Today: {clock.label.replace(/ \d\d:\d\d$/, '')}.</b> The site uses the real clock. To see the demo story (week 44, Wed 28 Oct), switch to demo mode.{timerEnabled() ? ' Reminders after a sick report are sent by themselves.' : ''}</span>
              <Help topic="clock" />
              <button formAction={setClockMode.bind(null, false)} className="ml-auto rounded-md border-[1.5px] border-[#0B6B5E] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B6B5E] hover:bg-[#E2F2EE]">Switch to demo mode</button>
            </>
          )}
        </form>

        <form className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${approvals.length ? 'border-[1.5px] border-[#1F4489] bg-[#F3F7FE]' : 'border border-[#DCE3DF] bg-white'}`}>
          <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
          <div className="flex flex-wrap items-center">
            <span className={`font-semibold ${approvals.length ? 'text-[#1F4489]' : ''}`}>Requests</span><Help topic="requests" />
            <span className="ml-3 text-[#4B5A53]">{approvals.length === 0 ? 'No requests waiting.' : 'Another restaurant asks to borrow one of your people. Nothing happens until you answer.'}</span>
          </div>
          {approvals.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 py-1">
              <span><b>{a.full_name}</b> {a.code} → {a.zone} · {dayLabel(a.day)} · {pay(a.rate)} · the hours go on the month-end paper between the two companies</span>
              <button formAction={answerLending.bind(null, a.id, true)} className="rounded-md bg-[#1F4489] px-3 py-1 text-xs font-semibold text-white">Approve</button>
              <button formAction={answerLending.bind(null, a.id, false)} className="rounded-md border border-[#1F4489] px-3 py-1 text-xs font-semibold text-[#1F4489]">Refuse</button>
            </div>
          ))}
        </form>

        {away.length > 0 && (
          <div className="mb-4 rounded-lg border border-[#DCE3DF] bg-white px-4 py-3 text-sm">
            <div className="mb-1 font-semibold">While you were away — done automatically</div>
            {away.map((e) => <div key={e.id}><span className="font-mono text-xs text-[#4B5A53]">{when(e.at)}</span> {plain(e.what)}</div>)}
          </div>
        )}

        {cover && <CoverPanel {...cover} letter={letter} monday={monday} />}

        <div className="mb-4 flex flex-wrap items-center gap-3">
          {s.role === 'gm' && (
            <div className="flex w-fit gap-1.5 rounded-lg bg-[#EEF1EF] p-1">
              {['A', 'B', 'C'].map((l) => <a key={l} href={`/schedule?branch=${l}&week=${monday}`} className={`rounded-md px-4 py-2 text-sm font-semibold ${l === letter ? 'bg-[#15201B] text-white' : ''}`}>Branch {l}</a>)}
            </div>
          )}
          <div className="flex gap-1.5 text-sm font-semibold">
            <a href={link(addDays(monday, -7))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">← Week {isoWeek(addDays(monday, -7))}</a>
            {monday !== mondayOf(today) && <a href={link(mondayOf(today))} className="rounded-lg border border-[#0B6B5E] bg-white px-3 py-2 text-[#0B6B5E]">This week</a>}
            <a href={link(addDays(monday, 7))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">Week {isoWeek(addDays(monday, 7))} →</a>
          </div>
          {!week?.published_at && (
            <div className="ml-auto flex gap-2">
              <form action={generateWeek}>
                <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
                <button className="rounded-lg border border-[#0B6B5E] bg-white px-4 py-2 text-sm font-semibold text-[#0B6B5E]">Generate from patterns</button>
              </form>
              {(week?.generated_at || shifts.length > 0) && (
                <form action={publishWeek}>
                  <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
                  <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">Send week {isoWeek(monday)} to workers</button>
                </form>
              )}
            </div>
          )}
        </div>

        {gaps.length > 0 && (
          <div className="mb-4 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-4 py-2.5 text-sm text-[#8F2414]">
            <div className="font-semibold">Too few people planned at {gaps.length === 1 ? 'one station' : `${gaps.length} stations`} on some days</div>
            {gaps.map((g) => <div key={g.st.id}><b>{g.st.name}</b> {letter}-{g.st.code} (needs {g.st.headcount ?? 1}): {g.days.map((d) => `${dayLabel(d)} ${planned(g.st, d)}/${g.st.headcount ?? 1}`).join(', ')}</div>)}
            <div className="mt-1 text-xs">Give someone that station and a pattern whose days fit (Staff page) and generate again — or click a day off to add a shift by hand.</div>
          </div>
        )}

        {shifts.length > 0 && (
          <section className="mb-4">
            <div className="mb-2 flex flex-wrap items-center">
              <h2 className="font-bold">Warnings</h2><Help topic="warnings" />
              {violations.length > 0 && <span className={`ml-3 text-sm font-semibold ${errors.length ? 'text-[#8F2414]' : 'text-[#7A4B00]'}`}>{errors.length ? `${errors.length} law problem${errors.length > 1 ? 's' : ''} to fix this week` : 'Nothing to fix — for your information'}</span>}
            </div>
            {violations.length === 0
              ? <p className="rounded-lg border border-[#B9DEC6] bg-[#EEF8F1] px-4 py-2.5 text-sm font-semibold text-[#1D6B3E]">✓ No warnings this week — the schedule follows all rules. <span className="font-normal">The average over the month is checked at Month end.</span></p>
              : <RuleCards anchors violations={violations} week={isoWeek(monday)} name={(id) => { const w = who(id); return w ? `${w.full_name} ${w.code}` : undefined; }} />}
          </section>
        )}

        {shifts.length === 0 && !week?.published_at && (
          <form action={generateWeek} className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border-[1.5px] border-dashed border-[#0B6B5E] bg-white px-4 py-3 text-sm">
            <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
            <span><b>Week {isoWeek(monday)} has no shifts yet.</b> Fill it from each person’s work pattern, check it, change single days by hand, then send it to workers.</span>
            <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">Generate week {isoWeek(monday)}</button>
          </form>
        )}

        {adding && (
          <form className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4 text-sm">
            <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
            <div className="w-full">
              <div className="text-xs font-semibold text-[#0B6B5E]">Add a shift by hand</div>
              <div className="text-lg font-bold">{adding.worker.full_name} · {dayLabel(adding.day)}</div>
              <div className="text-xs text-[#4B5A53]">Checked against the Labour Code before it is saved. The unpaid break is set from the branch setting (Patterns page).</div>
            </div>
            <label className="text-xs font-semibold">Station
              <select name="station" defaultValue={adding.worker.station_id ?? ''} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal">
                {stations.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold">Start<input name="start" type="time" required defaultValue={branch.open_time} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
            <label className="text-xs font-semibold">End<input name="end" type="time" required defaultValue={branch.close_time} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
            {week?.published_at && <label className="text-xs font-semibold">Reason (this week was already sent to workers)<input name="reason" required className="mt-0.5 block w-64 rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" placeholder="e.g. extra cook for a big booking" /></label>}
            <button formAction={addShift.bind(null, adding.worker.id, adding.day)} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">Add shift</button>
            <a href={`/schedule?branch=${letter}&week=${monday}`} className="py-2 text-sm font-semibold text-[#4B5A53] hover:underline">Cancel</a>
          </form>
        )}

        {moving && <MovePanel shift={moving} workers={workers} checkShifts={checkShifts} problems={violations.filter((v) => v.level === 'error' && v.worker_id === moving.worker_id && flags(v, moving.day))} letter={letter} monday={monday} published={!!week?.published_at} today={today} />}

        <ScheduleGrid stations={stations} workers={workers} shifts={shifts} branch={letter} days={days} today={today} violations={violations} selected={moving?.id}
          moveHref={(x) => (x.worker_id && (x.kind === 'planned' || x.kind === 'leave') && x.day >= today ? `/schedule?branch=${letter}&week=${monday}&move=${x.id}` : null)}
          coverHref={(x) => `/schedule?branch=${letter}&week=${monday}&cover=${x.id}`}
          addHref={(wid, d) => (d >= today ? `/schedule?branch=${letter}&week=${monday}&add=${wid}_${d}` : null)} />
        <p className="mt-4 text-xs text-[#4B5A53]">Generate fills the week from each person’s work pattern (drawn on the Patterns page). Single days can be added, changed or removed by hand. “Send to workers” records the moment workers were told. Every shift is checked against the law over any 7 days in a row, also across two weeks.</p>
      </main>
    </>
  );
}
