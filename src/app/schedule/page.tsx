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
import { LeaveRequestCard } from '@/components/LeaveCard';
import { HolidayRequestCard } from '@/components/HolidayCard';
import { holidayCards } from '@/lib/holiday';
import { availability, dataCards, daysCards, swapCards } from '@/lib/requests';
import { DataCard, DaysCard, SwapCard } from '@/components/RequestCards';
import { leaveClashes } from '@/lib/worker';
import { coverOffers, loadCover, rankCandidates } from '@/lib/cover';
import { getClock } from '@/lib/clock';
import { timerEnabled } from '@/lib/ticker';
import { HOLIDAYS, addDays, dayLabel, dayMonth, isoWeek, longDay, mondayOf, weekChoices, weekDays, weekRange } from '@/lib/dates';
import { WeekJump } from '@/components/WeekJump';
import { weekName } from '@/lib/rotation';
import { W, pay, plain } from '@/lib/words';
import { busyDays, daysInRange, groupBusy, lastBusyDay, need, needsSummary, rangeLabel } from '@/lib/busy';
import { LEAVE_COLUMNS, approvedLeaves, owesText, splitOf, uncovered, uncoveredLabel, waitingCards, type LeaveRow } from '@/lib/leave';
import { monthEnd } from '@/lib/timesheet';
import { checkAll, checkPublish, type WorkShift } from '@/lib/rules/rules';
import { FirstSteps } from '@/components/FirstSteps';
import { addShift, answerLending, copyBusy, generateWeek, makeUp, moveClock, publishWeek, removeBusy, saveBusy, setClockMode } from './actions';

// What became of a request to lend one of this restaurant's people to another restaurant, in plain words.
const lendingState = (status: string, approved: boolean, first: string) =>
  status === 'refused' ? 'refused: nothing changes for ' + first
    : !approved ? 'no longer needed'
      : status === 'pending' ? `approved · waiting for ${first}’s answer`
        : status === 'accepted' ? `approved · ${first} accepted and works there that day`
          : status === 'declined' ? `approved · ${first} said no`
            : `approved · ${first} did not answer in time`;
const when = (t: Date) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// Everything the cover panel shows for one open shift.
async function coverData(q: Query, openShiftId: string) {
  const [c] = await q('select id, sick_shift_id from covers where open_shift_id = $1', [openShiftId]);
  if (!c) return null;
  return {
    cover: await loadCover(q, c.id),
    candidates: await rankCandidates(q, c.id),
    offers: await coverOffers(q, c.id),
    events: await q('select * from cover_events where cover_id = $1 order by id', [c.id]),
    deadline: (await q(`select * from deadlines where kind = 'NP-SD2' and worker_id = (select worker_id from shifts where id = $1)
                        order by created_at desc limit 1`, [c.sick_shift_id]))[0],
  };
}

// Manager: own branch only (the database refuses anything else). General manager: ?branch=A|B|C.
// Any week: ?week=YYYY-MM-DD (its Monday). Default = the week of today (in demo mode: the demo story's week 44).
export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ branch?: string; week?: string; msg?: string; move?: string; cover?: string; add?: string; busy?: string; copy?: string; pick?: string; owes?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  // ?busy=2026-11-20 or ?busy=2026-11-20_2026-11-22 opens the busy-day form for that day or those days
  const [busyFirst, busyLast = busyFirst] = (params.busy ?? '').split('_');
  const busyRange = daysInRange(busyFirst, busyLast);
  const data = await asUser(s.userId, async (q) => {
    const clock = await getClock(q);
    const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(params.week ?? '') ? params.week! : clock.today);
    const days = weekDays(monday);
    const [branch] = await q(`select b.id, b.name, b.break_rule, b.closed_on_holidays, c.name as company, to_char(b.open_time, 'HH24:MI') as open_time, to_char(b.close_time, 'HH24:MI') as close_time
                              from branches b join companies c on c.id = b.company_id where b.letter = $1`, [letter]);
    if (!branch) return null;
    return {
      clock, monday, days, branch,
      stations: await q<Station>('select id, code, name, sort, headcount from stations where branch_id = $1', [branch.id]),
      patternCount: (await q<{ n: number }>('select count(*)::int as n from patterns where branch_id = $1 and not archived', [branch.id]))[0].n,
      workers: await q<Worker & { pattern_id: string | null }>("select id, code, full_name, station_id, pattern_id, pattern, pattern_week from v_workers where branch_id = $1 and status = 'active'", [branch.id]),
      // the patterns themselves, to say whether a person has a long or a short week this week
      patterns: await q<{ id: string; weeks: number; days: never; anchor: string }>('select id, weeks, days, anchor::text as anchor from patterns where branch_id = $1', [branch.id]),
      shifts: await q<Shift>('select * from v_shifts where branch = $1 and day between $2 and $3', [letter, days[0], days[6]]),
      // for the rules engine: this branch's workers a week before and after too (rolling 7-day windows cross weeks)
      checkShifts: await q<WorkShift>(
        `select id, worker_id, day, start_time, end_time, kind, rate, station_id, break_minutes from v_shifts
         where worker_id in (select id from workers where branch_id = $1) and day between $2 and $3`, [branch.id, addDays(days[0], -7), addDays(days[6], 7)]),
      week: (await q('select generated_at, published_at from schedule_weeks where branch_id = $1 and week_start = $2', [branch.id, monday]))[0],
      // every week this restaurant has planned, for the "go to week" list (sent to workers or not)
      planned: await q<{ monday: string; sent: boolean }>('select week_start::text as monday, published_at is not null as sent from schedule_weeks where branch_id = $1 order by 1', [branch.id]),
      // lending requests for MY workers, waiting for my approval
      approvals: await q(`select o.id, o.zone, o.day, o.rate, w.full_name, w.code from offers o join v_workers w on w.id = o.worker_id
                          where o.status = 'awaiting_approval' and w.branch_id = $1`, [branch.id]),
      // … and those that were answered already (the day is still ahead, or it was asked in the last week): the Inbox
      // message "Approval needed" leads here, and the manager should see what became of it
      lent: await q<{ id: string; zone: string; day: string; start_time: string; end_time: string; status: string; full_name: string; code: string; approved: boolean }>(
        `select o.id, o.zone, o.day::text as day, o.start_time::text as start_time, o.end_time::text as end_time, o.status, w.full_name, w.code, o.approved_by is not null as approved
         from offers o join v_workers w on w.id = o.worker_id
         where o.tier = 3 and o.status <> 'awaiting_approval' and w.branch_id = $1 and (o.day >= app_today() or o.created_at > app_now() - interval '7 days')
         order by o.created_at desc limit 8`, [branch.id]),
      // "while you were away": what the system did by itself in this branch during the last 12 hours
      away: await q(`select e.id, e.at, e.what from cover_events e join covers c on c.id = e.cover_id
                     where c.branch_id = $1 and e.automatic and e.at > app_now() - interval '12 hours' order by e.id desc limit 8`, [branch.id]),
      cover: params.cover ? await coverData(q, params.cover) : null,
      // busy days of this week; and for the busy-day form (?busy=first_last): what is saved for its first day, and the last busy day to copy from
      busy: await busyDays(q, branch.id, days[0], days[6]),
      // leave early / come late: requests waiting for an answer (any week), the approved ones of this week, and ?owes=<id>
      leaveCards: await waitingCards(q, { id: branch.id, break_rule: branch.break_rule }, clock.today, Object.fromEntries([(params.pick ?? ':').split(':') as [string, string]])),
      splits: await approvedLeaves(q, { branchId: branch.id, from: days[0], to: days[6] }),
      // holiday requests waiting for an answer (any week), each with who can cover
      holidays: await holidayCards(q, branch.id),
      // the other worker requests waiting for an answer: swaps both agreed to, days someone can't work, certificates and data
      swaps: await swapCards(q, branch.id),
      daysAsked: await daysCards(q, branch.id),
      dataAsked: await dataCards(q, branch.id),
      // for planning this week: days people can't work, and who would like extra shifts
      avail: await availability(q, branch.id, days[0], days[6]),
      owes: params.owes ? (await q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where id = $1 and branch_id = $2 and status = 'approved' and missing = 'makeup'`, [params.owes, branch.id]))[0] ?? null : null,
      busyForm: busyRange ? { existing: (await busyDays(q, branch.id, busyRange[0], busyRange[0]))[0] ?? null, last: await lastBusyDay(q, branch.id, busyRange[0]) } : null,
    };
  });
  if (!data) return <p className="p-8">Branch not found.</p>;
  const { clock, monday, days, branch, stations, patternCount, patterns, workers: mine, shifts, checkShifts, week, planned, approvals, lent, away, cover, busy, busyForm, leaveCards, splits, owes, holidays, swaps, daysAsked, dataAsked, avail } = data;
  const today = clock.today;
  // each person with the name of their week ("long week" / "short week"), worked out for the week on the screen
  const own = mine.map((w) => ({ ...w, weekName: weekName(patterns.find((p) => p.id === w.pattern_id), w.pattern_week ?? 1, monday) }));
  // people with a shift here who are not active workers of this branch: lent in from another branch, or archived since
  const workers = [...own, ...shifts.filter((x) => x.worker_id && !own.some((w) => w.id === x.worker_id))
    .map((x) => ({ id: x.worker_id!, code: x.worker_code!, full_name: x.worker!, station_id: x.station_id,
      tag: x.worker_code!.startsWith(letter) ? 'Archived' : `from ${s.branches.find((b) => b.letter === x.worker_code![0])?.name ?? `branch ${x.worker_code![0]}`}` }))
    .filter((w, i, all) => all.findIndex((v) => v.id === w.id) === i)];
  const violations = [...checkAll(checkShifts, { from: days[0], to: days[6] }), ...(week?.published_at ? checkPublish(week.published_at, monday) : [])];
  const errors = violations.filter((v) => v.level === 'error');
  // every station needs `headcount` people every day: days with fewer (an open shift waiting for cover counts as covered)
  // Too few people: looked at by the hour, not by the day. On a station's day the rows are cut wherever one starts
  // or ends; a stretch with fewer people than needed is a gap ("17–22 nobody yet"). A shift waiting for a replacement
  // counts as somebody on the way (it has its own "nobody yet" place), and so does "one person less (approved)".
  // A public holiday on which this restaurant is closed (Patterns page) needs nobody, unless it was marked as a busy day.
  const waitingCount = leaveCards.length + approvals.length + holidays.length + swaps.length + daysAsked.length + dataAsked.length;   // everything in the box "Requests" that needs an answer
  const closedDay = (d: string) => Boolean(branch.closed_on_holidays) && HOLIDAYS.has(d) && !busy.some((x) => x.day === d);
  const stationGaps = (st: Station, d: string): string[] => {
    const rows = shifts.filter((x) => x.station_id === st.id && x.day === d && x.kind !== 'sick' && x.kind !== 'leave');
    if (rows.length === 0 && closedDay(d)) return [];
    const needed = need(st, d, busy), tag = busy.some((x) => x.day === d) ? ' (busy day)' : '';
    if (rows.length === 0) return [`${dayLabel(d)} 0 of ${needed}${tag}`];
    if (rows.some((x) => x.end_time <= x.start_time)) return rows.length < needed ? [`${dayLabel(d)} ${rows.length} of ${needed}${tag}`] : [];   // a shift over midnight: counted by the day
    const less = splits.filter((x) => x.day === d && x.takeover === 'none' && rows.some((s) => s.id === x.shift_id))
      .map((x) => ({ ...splitOf(x, branch.break_rule).rest, old: { start: x.old_start.slice(0, 5), end: x.old_end.slice(0, 5) } }));
    const all = [...rows.map((x) => ({ start_time: x.start_time.slice(0, 5), end_time: x.end_time.slice(0, 5), worker_id: x.worker_id ?? 'on the way' })),
      ...less.map((x) => ({ start_time: x.start, end_time: x.end, worker_id: 'approved' }))];
    const whole = { start: all.map((x) => x.start_time).sort()[0], end: all.map((x) => x.end_time).sort().reverse()[0] };
    return uncovered(all, whole, needed).map((u) => (u.start === whole.start && u.end === whole.end ? `${dayLabel(d)} ${u.have} of ${needed}${tag}` : `${dayLabel(d)} ${uncoveredLabel(u, needed)}${tag}`));
  };
  const gaps = shifts.length === 0 ? [] : stations
    .map((st) => ({ st, days: days.flatMap((d) => stationGaps(st, d)) }))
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
  // "Go to week": from a month back (or the first planned week) to three months ahead (or the last planned week),
  // and always the week on the screen. Each week says whether it is planned and whether it was sent to workers.
  const plannedDays = planned.map((p) => p.monday);
  const jump = weekChoices([addDays(today, -28), monday, ...plannedDays].sort()[0], [addDays(today, 84), monday, ...plannedDays].sort().reverse()[0])
    .map((w) => {
      const p = planned.find((x) => x.monday === w.monday);
      return { monday: w.monday, month: w.month, href: link(w.monday),
        label: `Week ${w.week} · ${w.range}${w.monday === mondayOf(today) ? ' · this week' : ''}${p ? (p.sent ? ' · sent' : ' · not sent yet') : ' · not planned'}` };
    });
  // busy days: the form opens for a day from today on; the button offers Friday to Sunday of this week when they are still ahead
  const busyLink = (from: string, to = from) => `/schedule?branch=${letter}&week=${monday}&busy=${from}${to !== from ? `_${to}` : ''}`;
  const busyOpen = busyRange && busyForm && busyRange[0] >= today ? { from: busyRange[0], to: busyRange[busyRange.length - 1], ...busyForm } : null;
  const copied = busyOpen && params.copy && busyOpen.last ? busyOpen.last : null;
  const firstFree = days.find((d) => d >= today);
  const busyButton = !firstFree ? null : days[4] >= today ? busyLink(days[4], days[6]) : busyLink(firstFree);

  return (
    <>
      <Header session={s} current="/schedule" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8">
        <Guide role={s.role === 'gm' && s.branches.length > 1 ? 'gm' : 'manager'} />
        <FirstSteps letter={letter} stations={stations.length} patterns={patternCount} workers={own.length} planned={shifts.length > 0} />
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[13px] font-medium text-[#4B5A53]">Week {isoWeek(monday)} · {weekRange(monday)} · {branch.name}{branch.company !== branch.name ? ` · ${branch.company}` : ''}</div>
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

        {params.msg && !cover && <p className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(params.msg)}</p>}

        {!s.demoGroup ? (
          <p className="mb-4 rounded-lg border border-dashed border-[#C9D3CE] bg-white px-3 py-2 text-sm">
            {clock.demo
              ? <><b>Demonstration mode.</b> This copy of ShiftLex pretends today is {longDay(today)}.</>
              : <><b>Today: {clock.label.replace(/ \d\d:\d\d$/, '')}.</b>{timerEnabled() ? ' Reminders after a sick report are sent by themselves.' : ''}</>}
          </p>
        ) : (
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
        )}

        {/* two or more people of one station on leave on the same day of this week */}
        {leaveClashes(shifts, workers, stations).map((c) => (
          <p key={c.day + c.station} role="alert" className="mb-2 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-4 py-2 text-sm text-[#8F2414]">
            <b>{c.station} · {dayLabel(c.day)}:</b> {c.names.join(' and ')} are on leave at the same time. Nobody of this station is planned unless you add someone.
          </p>
        ))}

        <form id="requests" className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${waitingCount ? 'border-[1.5px] border-[#1F4489] bg-[#F3F7FE]' : 'border border-[#DCE3DF] bg-white'}`}>
          <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
          <div className="flex flex-wrap items-center">
            <span className={`font-semibold ${waitingCount ? 'text-[#1F4489]' : ''}`}>Requests</span><Help topic="requests" />
            {waitingCount === 0 && <span className="ml-3 text-[#4B5A53]">No requests waiting.</span>}
          </div>
          {holidays.map((c) => <HolidayRequestCard key={c.id} card={c} />)}
          {swaps.map((r) => <SwapCard key={r.id} r={r} />)}
          {daysAsked.map((r) => <DaysCard key={r.id} r={r} />)}
          {dataAsked.map((r) => <DataCard key={r.id} r={r} />)}
          {leaveCards.map((c) => <LeaveRequestCard key={c.request.id} card={c} changeHref={(workerId) => `/schedule?branch=${letter}&week=${monday}&pick=${c.request.id}:${workerId}#requests`} />)}
          {approvals.length > 0 && <div className="mt-2 text-[#4B5A53]">Another restaurant asks to borrow one of your people. Nothing happens until you answer.</div>}
          {approvals.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 py-1">
              <span><b>{a.full_name}</b> {a.code} → {a.zone} · {dayLabel(a.day)} · {pay(a.rate)} · the hours go on the month-end paper between the two companies</span>
              <button formAction={answerLending.bind(null, a.id, true)} className="rounded-md bg-[#1F4489] px-3 py-1 text-xs font-semibold text-white">Approve</button>
              <button formAction={answerLending.bind(null, a.id, false)} className="rounded-md border border-[#1F4489] px-3 py-1 text-xs font-semibold text-[#1F4489]">Refuse</button>
            </div>
          ))}
          {lent.length > 0 && (
            <div className="mt-2 border-t border-[#DCE3DF] pt-2 text-[#4B5A53]">
              <div className="text-xs font-semibold">Lending requests that were answered already</div>
              {lent.map((l) => (
                <div key={l.id} className="py-0.5">
                  <b className="text-[#15201B]">{l.full_name}</b> {l.code} → {l.zone} · {dayMonth(l.day)} {l.start_time.slice(0, 5)}–{l.end_time.slice(0, 5)} · {lendingState(l.status, l.approved, l.full_name.split(' ')[0])}
                </div>
              ))}
            </div>
          )}
        </form>

        {owes && (owes.makeup_shift_id
          ? <p className="mb-4 rounded-lg border border-[#B9DEC6] bg-[#EEF8F1] px-4 py-2.5 text-sm text-[#1D6B3E]">✓ {owes.worker_name}’s {owes.missing_hours} hours are already planned as an extra shift.</p>
          : (
            <form className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4 text-sm">
              <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
              <div className="w-full">
                <div className="text-xs font-semibold text-[#0B6B5E]">Hours to make up</div>
                <div className="text-lg font-bold">{owesText(owes.worker_name, owes.missing_hours ?? 0)}</div>
                <div className="text-xs text-[#4B5A53]">Choose a day this month that is still ahead. ShiftLex adds a shift of that length for {owes.worker_name} and checks it against the law first.</div>
              </div>
              <label className="text-xs font-semibold">Day<input name="day" type="date" required min={today} max={monthEnd(owes.day.slice(0, 7))} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
              <label className="text-xs font-semibold">Start<input name="start" type="time" required defaultValue={branch.open_time} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
              <button formAction={makeUp.bind(null, owes.id)} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">Add the extra shift</button>
              <a href={link(monday)} className="py-2 text-sm font-semibold text-[#4B5A53] hover:underline">Cancel</a>
            </form>
          ))}

        {away.length > 0 && (
          <div className="mb-4 rounded-lg border border-[#DCE3DF] bg-white px-4 py-3 text-sm">
            <div className="mb-1 font-semibold">While you were away — done automatically</div>
            {away.map((e) => <div key={e.id}><span className="font-mono text-xs text-[#4B5A53]">{when(e.at)}</span> {plain(e.what)}</div>)}
          </div>
        )}

        {cover && <CoverPanel {...cover} letter={letter} monday={monday} msg={params.msg ? plain(params.msg) : null} />}

        <div className="mb-4 flex flex-wrap items-center gap-3">
          {s.role === 'gm' && s.branches.length > 1 && (
            <div className="flex w-fit gap-1.5 rounded-lg bg-[#EEF1EF] p-1">
              {s.branches.map(({ letter: l }) => <a key={l} href={`/schedule?branch=${l}&week=${monday}`} className={`rounded-md px-4 py-2 text-sm font-semibold ${l === letter ? 'bg-[#15201B] text-white' : ''}`}>Branch {l}</a>)}
            </div>
          )}
          <div className="flex gap-1.5 text-sm font-semibold">
            <a href={link(addDays(monday, -7))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">← Week {isoWeek(addDays(monday, -7))}</a>
            {monday !== mondayOf(today) && <a href={link(mondayOf(today))} className="rounded-lg border border-[#0B6B5E] bg-white px-3 py-2 text-[#0B6B5E]">This week</a>}
            <a href={link(addDays(monday, 7))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">Week {isoWeek(addDays(monday, 7))} →</a>
            <WeekJump current={monday} weeks={jump} />
          </div>
          {busyButton && <a href={busyButton} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2 text-sm font-semibold hover:border-[#0B6B5E]">+ Busy day</a>}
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

        {busy.length > 0 && (
          <div className="mb-4 rounded-lg border border-[#EBD3AE] bg-[#FFF8EC] px-4 py-2.5 text-sm text-[#7A4B00]">
            <div className="flex items-center font-semibold">Busy days this week<Help topic="busyDay" /></div>
            {groupBusy(busy).map((b) => (
              <div key={b.from}><b>{rangeLabel(b.from, b.to)}</b> · needs {needsSummary(b.needs, stations) || 'the normal number of people'}{b.note ? <> · “{b.note}”</> : ''}
                {b.to >= today && <> · <a href={busyLink(b.from < today ? today : b.from, b.to)} className="font-semibold underline">Change</a></>}</div>
            ))}
          </div>
        )}

        {busyOpen && (
          <form key={`${busyOpen.from}_${busyOpen.to}_${params.copy ?? ''}`} action={saveBusy} className="mb-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4 text-sm">
            <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
            <input type="hidden" name="range" value={`${busyOpen.from}_${busyOpen.to}`} />
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center text-xs font-semibold text-[#0B6B5E]">Busy day<Help topic="busyDay" /></div>
                <div className="text-lg font-bold">{rangeLabel(busyOpen.from, busyOpen.to)}{busyOpen.existing ? <span className="ml-2 text-sm font-medium text-[#7A4B00]">already marked as busy</span> : ''}</div>
                <div className="max-w-[760px] text-xs text-[#4B5A53]">Expecting more guests? Say how many people each station needs. The schedule then shows where too few are planned, so you can add shifts before you send the week to workers. A day you do not mark keeps the normal number.</div>
              </div>
              <a href={link(monday)} className="text-sm font-semibold text-[#4B5A53] hover:underline">Cancel</a>
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold">First busy day<input name="from" type="date" required min={today} defaultValue={busyOpen.from} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
              <label className="text-xs font-semibold">Last busy day<input name="to" type="date" required min={today} defaultValue={busyOpen.to} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
              <span className="pb-2 text-xs text-[#4B5A53]">Days in a row get the same numbers, for example Friday to Sunday. For one day, give the same date twice.</span>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {stations.map((st) => (
                <label key={st.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F3F5F4] px-3 py-2">
                  <span className="font-semibold">{st.name} <span className="block text-xs font-normal text-[#6B7872]">normally {st.headcount ?? 1}</span></span>
                  <input name={`need_${st.id}`} type="number" min={1} max={50} required aria-label={`${st.name}: people needed`}
                    defaultValue={(copied ?? busyOpen.existing)?.needs[st.id] ?? st.headcount ?? 1} className="w-16 rounded-md border border-[#C9D3CE] bg-white px-2 py-1 text-right text-sm" />
                </label>
              ))}
            </div>
            <label className="mt-3 block text-xs font-semibold">Note: why is it busy?
              <input name="note" maxLength={200} defaultValue={(copied ?? busyOpen.existing)?.note ?? ''} placeholder="e.g. company party, 60 guests" className="mt-0.5 block w-full rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" />
            </label>
            {copied && <p className="mt-2 text-xs font-semibold text-[#0A5449]">Filled in from the last busy day, {longDay(copied.day)}. Change anything you like, then save.</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">Save busy days</button>
              {busyOpen.last
                ? <button formAction={copyBusy} formNoValidate className="rounded-lg border border-[#0B6B5E] bg-white px-4 py-2 text-sm font-semibold text-[#0B6B5E]">Copy from last busy day ({dayLabel(busyOpen.last.day)})</button>
                : <span className="text-xs text-[#6B7872]">No earlier busy day to copy from yet.</span>}
              {busyOpen.existing && <button formAction={removeBusy} formNoValidate className="rounded-lg border border-[#C2412C] bg-white px-4 py-2 text-sm font-semibold text-[#8F2414]">Back to normal days</button>}
            </div>
          </form>
        )}

        {gaps.length > 0 && (
          <div className="mb-4 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-4 py-2.5 text-sm text-[#8F2414]">
            <div className="font-semibold">Too few people planned at {gaps.length === 1 ? 'one station' : `${gaps.length} stations`} on some days</div>
            {gaps.map((g) => <div key={g.st.id}><b>{g.st.name}</b> {letter}-{g.st.code}: {g.days.join(', ')}</div>)}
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

        <ScheduleGrid stations={stations} workers={workers} shifts={shifts} branch={letter} days={days} today={today} closed={days.filter(closedDay)} busy={busy} busyHref={(d) => (d >= today ? busyLink(d) : null)} splits={splits} unavailable={avail.days} wantsExtra={avail.extra}
          violations={violations} selected={moving?.id}
          moveHref={(x) => (x.worker_id && (x.kind === 'planned' || x.kind === 'leave') && x.day >= today ? `/schedule?branch=${letter}&week=${monday}&move=${x.id}` : null)}
          coverHref={(x) => `/schedule?branch=${letter}&week=${monday}&cover=${x.id}`}
          addHref={(wid, d) => (d >= today ? `/schedule?branch=${letter}&week=${monday}&add=${wid}_${d}` : null)} />
        <p className="mt-4 text-xs text-[#4B5A53]">Generate fills the week from each person’s work pattern (drawn on the Patterns page). Single days can be added, changed or removed by hand. “Send to workers” records the moment workers were told. Every shift is checked against the law over any 7 days in a row, also across two weeks.</p>
      </main>
    </>
  );
}
