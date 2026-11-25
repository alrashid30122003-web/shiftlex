export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query } from '@/lib/db';
import { Header } from '@/components/Header';
import { ScheduleGrid, flags, type Lending, type Shift, type Station, type Worker } from '@/components/ScheduleGrid';
import { MovePanel } from '@/components/MovePanel';
import { CoverPanel } from '@/components/CoverPanel';
import { Help } from '@/components/Help';
import { Guide } from '@/components/Guide';
import { RuleCards } from '@/components/RuleCard';
import { LeaveRequestCard } from '@/components/LeaveCard';
import { HolidayRequestCard } from '@/components/HolidayCard';
import { LangSwitch } from '@/components/LangSwitch';
import { holidayCards } from '@/lib/holiday';
import { availability, dataCards, daysCards, swapCards } from '@/lib/requests';
import { DataCard, DaysCard, SwapCard } from '@/components/RequestCards';
import { leaveClashes } from '@/lib/worker';
import { coverOffers, loadCover, rankCandidates } from '@/lib/cover';
import { getClock } from '@/lib/clock';
import { timerEnabled } from '@/lib/ticker';
import { HOLIDAYS, addDays, holidayName, isoWeek, mondayOf, weekChoices, weekDays } from '@/lib/dates';
import { WeekJump } from '@/components/WeekJump';
import { weekName } from '@/lib/rotation';
import { plain } from '@/lib/words';
import { busyDays, daysInRange, groupBusy, lastBusyDay, need, needsSummary } from '@/lib/busy';
import { LEAVE_COLUMNS, approvedLeaves, owesText, splitOf, uncovered, uncoveredLabel, waitingCards, type LeaveRow } from '@/lib/leave';
import { monthEnd } from '@/lib/timesheet';
import { checkAll, checkPublish, type WorkShift } from '@/lib/rules/rules';
import { texts as workerTexts } from '@/lib/worker-texts';
import { scheduleTexts } from '@/lib/schedule-texts';
import { coverage as coverageOf, lendingGroups, shortRange } from '@/lib/schedule-view';
import { GettingStarted } from '@/components/GettingStarted';
import { gettingStarted } from '@/lib/getting-started';
import { addShift, answerLending, copyBusy, generateWeek, hideGettingStarted, makeUp, moveClock, publishWeek, removeBusy, saveBusy, setClockMode, setScheduleLang, setScheduleView } from './actions';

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

type Params = { branch?: string; week?: string; msg?: string; move?: string; cover?: string; add?: string; busy?: string; copy?: string; pick?: string; owes?: string; show?: string };

// Manager: own branch only (the database refuses anything else). General manager: ?branch=A|B|C.
// Any week: ?week=YYYY-MM-DD (its Monday). Default = the week of today (in demo mode: the demo story's week 44).
// The grid comes first: warnings, too few people and requests are chips at the top that open their list
// (?show=warnings|gaps|requests); the full Requests box is shown by itself only while something waits for an answer.
export default async function SchedulePage({ searchParams }: { searchParams: Promise<Params> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const t = scheduleTexts(s.lang), w8 = workerTexts(s.lang);
  const dayName = (d: string) => w8.dayShort(d);              // "Wed 28" / "Tr 28"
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
      // Compact or Detailed grid: remembered with the login
      // Compact or Detailed grid, and whether "Getting started" was hidden: remembered with the login
      me: (await q<{ compact: boolean; gs_hidden: boolean }>('select schedule_compact as compact, getting_started_hidden as gs_hidden from profiles where user_id = app_user()'))[0]
        ?? { compact: false, gs_hidden: false },
      // the facts behind "Getting started": who has no login yet, next week planned / sent, a sick report tried,
      // and a shift of tomorrow to try "Mark sick" on
      gs: await (async () => {
        const next = addDays(mondayOf(clock.today), 7);
        const [r] = await q<{ without_login: number; next_shifts: number; next_sent: boolean | null; sick_tried: boolean; tomorrow: string | null }>(
          `select (select count(*)::int from v_workers w where w.branch_id = $1 and w.status = 'active'
                     and not exists (select 1 from logins_of($1) l where l.worker_id = w.id)) as without_login,
                  (select count(*)::int from v_shifts where branch = $2 and day between $3 and $4) as next_shifts,
                  (select published_at is not null from schedule_weeks where branch_id = $1 and week_start = $3) as next_sent,
                  exists (select 1 from covers where branch_id = $1) as sick_tried,
                  (select id from v_shifts where branch = $2 and day = $5 and worker_id is not null and kind = 'planned' order by start_time, worker_code limit 1) as tomorrow`,
          [branch.id, letter, next, addDays(next, 6), addDays(clock.today, 1)]);
        return { next, ...r };
      })(),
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
      approvals: await q(`select o.id, o.zone, o.day::text as day, o.rate, w.full_name, w.code from offers o join v_workers w on w.id = o.worker_id
                          where o.status = 'awaiting_approval' and w.branch_id = $1`, [branch.id]),
      // … and those I answered already (the day is still ahead, or it was asked in the last week): either still in
      // progress (approved, the worker has not answered) or answered. The Inbox message "Approval needed" leads here.
      lent: await q<{ id: string; zone: string; day: string; start_time: string; end_time: string; status: string; full_name: string; code: string; approved: boolean }>(
        `select o.id, o.zone, o.day::text as day, o.start_time::text as start_time, o.end_time::text as end_time, o.status, w.full_name, w.code, o.approved_by is not null as approved
         from offers o join v_workers w on w.id = o.worker_id
         where o.tier = 3 and o.status <> 'awaiting_approval' and w.branch_id = $1 and (o.day >= app_today() or o.created_at > app_now() - interval '7 days')
         order by o.created_at desc limit 8`, [branch.id]),
      // this week's lending of my people, for their cells: approved and waiting for their answer, or agreed
      lentWeek: await q<{ worker_id: string; day: string; zone: string; status: string }>(
        `select o.worker_id, o.day::text as day, o.zone, o.status from offers o join workers w on w.id = o.worker_id
         where w.branch_id = $1 and o.tier = 3 and o.approved_by is not null and o.status in ('pending', 'accepted') and o.day between $2 and $3`, [branch.id, days[0], days[6]]),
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
  const { clock, monday, days, branch, me, gs, stations, patternCount, patterns, workers: mine, shifts, checkShifts, week, planned, approvals, lent, lentWeek, away, cover, busy, busyForm, leaveCards, splits, owes, holidays, swaps, daysAsked, dataAsked, avail } = data;
  const today = clock.today;
  const compact = me.compact;
  const when = (x: Date) => new Date(x).toLocaleString(s.lang === 'lt' ? 'lt-LT' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
  const branchName = (l: string) => s.branches.find((b) => b.letter === l)?.name ?? t.branchTab(l);
  // each person with the name of their week ("long week" / "short week"), worked out for the week on the screen
  const own = mine.map((w) => ({ ...w, weekName: weekName(patterns.find((p) => p.id === w.pattern_id), w.pattern_week ?? 1, monday) }));
  // people with a shift here who are not active workers of this branch: lent in from another branch, or archived since
  const workers = [...own, ...shifts.filter((x) => x.worker_id && !own.some((w) => w.id === x.worker_id))
    .map((x) => ({ id: x.worker_id!, code: x.worker_code!, full_name: x.worker!, station_id: x.station_id,
      tag: x.worker_code!.startsWith(letter) ? t.archived : t.fromBranch(branchName(x.worker_code![0])) }))
    .filter((w, i, all) => all.findIndex((v) => v.id === w.id) === i)];
  const violations = [...checkAll(checkShifts, { from: days[0], to: days[6] }), ...(week?.published_at ? checkPublish(week.published_at, monday) : [])];
  const errors = violations.filter((v) => v.level === 'error');
  // Too few people: looked at by the hour, not by the day. On a station's day the rows are cut wherever one starts
  // or ends; a stretch with fewer people than needed is a gap ("17–22 nobody yet"). A shift waiting for a replacement
  // counts as somebody on the way (it has its own "nobody yet" place), and so does "one person less (approved)".
  // A public holiday on which this restaurant is closed (Patterns page) needs nobody, unless it was marked as a busy day.
  const closedDay = (d: string) => Boolean(branch.closed_on_holidays) && HOLIDAYS.has(d) && !busy.some((x) => x.day === d);
  const stationGaps = (st: Station, d: string): string[] => {
    const rows = shifts.filter((x) => x.station_id === st.id && x.day === d && x.kind !== 'sick' && x.kind !== 'leave');
    if (rows.length === 0 && closedDay(d)) return [];
    const needed = need(st, d, busy), isBusy = busy.some((x) => x.day === d);
    if (rows.length === 0) return [t.gapLine(dayName(d), 0, needed, isBusy)];
    if (rows.some((x) => x.end_time <= x.start_time)) return rows.length < needed ? [t.gapLine(dayName(d), rows.length, needed, isBusy)] : [];   // a shift over midnight: counted by the day
    const less = splits.filter((x) => x.day === d && x.takeover === 'none' && rows.some((r) => r.id === x.shift_id))
      .map((x) => ({ ...splitOf(x, branch.break_rule).rest, old: { start: x.old_start.slice(0, 5), end: x.old_end.slice(0, 5) } }));
    const all = [...rows.map((x) => ({ start_time: x.start_time.slice(0, 5), end_time: x.end_time.slice(0, 5), worker_id: x.worker_id ?? 'on the way' })),
      ...less.map((x) => ({ start_time: x.start, end_time: x.end, worker_id: 'approved' }))];
    const whole = { start: all.map((x) => x.start_time).sort()[0], end: all.map((x) => x.end_time).sort().reverse()[0] };
    return uncovered(all, whole, needed).map((u) => (u.start === whole.start && u.end === whole.end ? t.gapLine(dayName(d), u.have, needed, isBusy) : `${dayName(d)} ${uncoveredLabel(u, needed)}${isBusy ? ` (${t.busyMark})` : ''}`));
  };
  const gaps = shifts.length === 0 ? [] : stations
    .map((st) => ({ st, days: days.flatMap((d) => stationGaps(st, d)) }))
    .filter((g) => g.days.length > 0);
  const gapDays = gaps.reduce((n, g) => n + g.days.length, 0);
  // the row under the days: people planned / needed per day (orange when short)
  const coverage = shifts.length === 0 ? undefined : coverageOf(stations, shifts, days, (id, d) => need(stations.find((st) => st.id === id)!, d, busy), closedDay,
    new Set(splits.map((x) => x.takeover_shift_id).filter((x): x is string => Boolean(x))));
  // requests: n wait for my answer; m are lending requests I approved and the worker has not answered yet
  const { inProgress, answered } = lendingGroups(lent);
  const waitingCount = leaveCards.length + approvals.length + holidays.length + swaps.length + daysAsked.length + dataAsked.length;
  const lending: Lending[] = lentWeek.map((l) => ({ worker_id: l.worker_id, day: l.day, to: branchName(l.zone[0]), waiting: l.status === 'pending' }));
  // adding a shift by hand: ?add=<worker id>_<day>, only for a day from today on where that person has nothing yet
  const [addWorker, addDay] = (params.add ?? '').split('_');
  const adding = workers.find((w) => w.id === addWorker && w.station_id) && days.includes(addDay) && addDay >= today
    && !shifts.some((x) => x.worker_id === addWorker && x.day === addDay) ? { worker: workers.find((w) => w.id === addWorker)!, day: addDay } : null;
  const who = (id: string | null) => workers.find((w) => w.id === id);
  const moving = shifts.find((x) => x.id === params.move && x.worker_id && (x.kind === 'planned' || x.kind === 'leave') && x.day >= today);
  const open = shifts.filter((x) => x.worker_id === null).length;
  const sick = shifts.filter((x) => x.kind === 'sick').length;
  const link = (m: string) => `/schedule?branch=${letter}&week=${m}`;
  const here = link(monday);
  // the lists behind the chips at the top: one open at a time, the chip closes it again
  const show = ['warnings', 'gaps', 'requests'].includes(params.show ?? '') ? params.show : null;
  const toggle = (what: string) => (show === what ? here : `${here}&show=${what}`);
  // "Go to week": from a month back (or the first planned week) to three months ahead (or the last planned week),
  // and always the week on the screen. Each week says whether it is planned and whether it was sent to workers.
  const plannedDays = planned.map((p) => p.monday);
  const jump = weekChoices([addDays(today, -28), monday, ...plannedDays].sort()[0], [addDays(today, 84), monday, ...plannedDays].sort().reverse()[0])
    .map((w) => {
      const p = planned.find((x) => x.monday === w.monday);
      const thu = addDays(w.monday, 3);
      return { monday: w.monday, month: `${w8.month(thu.slice(0, 7))} ${thu.slice(0, 4)}`, href: link(w.monday),
        label: t.weekOption(w.week, shortRange(w.monday, addDays(w.monday, 6), s.lang), p ? (p.sent ? 'sent' : 'draft') : 'none', w.monday === mondayOf(today)) };
    });
  // busy days: the form opens for a day from today on; the button offers Friday to Sunday of this week when they are still ahead
  const busyLink = (from: string, to = from) => `${here}&busy=${from}${to !== from ? `_${to}` : ''}`;
  const busyOpen = busyRange && busyForm && busyRange[0] >= today ? { from: busyRange[0], to: busyRange[busyRange.length - 1], ...busyForm } : null;
  const copied = busyOpen && params.copy && busyOpen.last ? busyOpen.last : null;
  const firstFree = days.find((d) => d >= today);
  const busyButton = !firstFree ? null : days[4] >= today ? busyLink(days[4], days[6]) : busyLink(firstFree);
  const range = (a: string, b: string) => (a === b ? w8.day(a) : `${w8.day(a)} – ${w8.day(b)}`);
  const chip = 'rounded-full px-3 py-1.5 font-semibold';
  const fieldCls = 'mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal';

  // the Requests list: waiting cards (only when there are some), then in progress, then answered
  const requestsBox = (
    <form id="requests" className={`mb-4 scroll-mt-4 rounded-lg px-4 py-2.5 text-sm ${waitingCount ? 'border-[1.5px] border-[#1F4489] bg-[#F3F7FE]' : 'border border-[#DCE3DF] bg-white'}`}>
      <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
      <div className="flex flex-wrap items-center">
        <span className={`font-semibold ${waitingCount ? 'text-[#1F4489]' : ''}`}>{t.requestsTitle}</span><Help topic="requests" />
        {waitingCount === 0 && <span className="ml-3 text-[#4B5A53]">{t.noneWaiting}</span>}
        {waitingCount === 0 && <a href={here} className="ml-auto text-xs font-semibold text-[#4B5A53] hover:underline">{t.close}</a>}
      </div>
      {holidays.map((c) => <HolidayRequestCard key={c.id} card={c} lang={s.lang} />)}
      {swaps.map((r) => <SwapCard key={r.id} r={r} lang={s.lang} />)}
      {daysAsked.map((r) => <DaysCard key={r.id} r={r} lang={s.lang} />)}
      {dataAsked.map((r) => <DataCard key={r.id} r={r} lang={s.lang} />)}
      {leaveCards.map((c) => <LeaveRequestCard key={c.request.id} card={c} lang={s.lang} changeHref={(workerId) => `${here}&pick=${c.request.id}:${workerId}#requests`} />)}
      {approvals.length > 0 && <div className="mt-2 text-[#4B5A53]">{t.borrowAsk}</div>}
      {approvals.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center gap-2 py-1">
          <span><b>{a.full_name}</b> {a.code} {t.borrowLine(a.zone, dayName(a.day), t.pay(Number(a.rate)))}</span>
          <button formAction={answerLending.bind(null, a.id, true)} className="rounded-md bg-[#1F4489] px-3 py-1 text-xs font-semibold text-white">{t.approve}</button>
          <button formAction={answerLending.bind(null, a.id, false)} className="rounded-md border border-[#1F4489] px-3 py-1 text-xs font-semibold text-[#1F4489]">{t.refuse}</button>
        </div>
      ))}
      {([[t.inProgressHead, inProgress, t.nothingInProgress], [t.answeredHead, answered, t.nothingAnswered]] as const).map(([head, rows, none]) => (
        (rows.length > 0 || waitingCount === 0) && (
          <div key={head} className="mt-2 border-t border-[#DCE3DF] pt-2 text-[#4B5A53]">
            <div className="text-xs font-semibold">{head}</div>
            {rows.length === 0 && <div className="py-0.5">{none}</div>}
            {rows.map((l) => (
              <div key={l.id} className="py-0.5">
                <b className="text-[#15201B]">{l.full_name}</b> {l.code} → {l.zone} · {w8.dateOnly(l.day)} {l.start_time.slice(0, 5)}–{l.end_time.slice(0, 5)} · {t.lending(l.status, l.approved, l.full_name.split(' ')[0])}
              </div>
            ))}
          </div>
        )
      ))}
    </form>
  );

  return (
    <>
      <Header session={s} current="/schedule" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8">
        <Guide role={s.role === 'gm' && s.branches.length > 1 ? 'gm' : 'manager'} />
        {/* "Getting started": until every step is done, or "Hide this list" */}
        {!me.gs_hidden && (() => {
          const items = gettingStarted(
            { stations: stations.length, workers: own.length, withoutLogin: gs.without_login, patterns: patternCount, nextWeek: isoWeek(gs.next),
              nextPlanned: gs.next_shifts > 0, nextSent: Boolean(gs.next_sent), demo: s.demoGroup, sickTried: gs.sick_tried },
            { stations: `/staff?branch=${letter}#stations`, staff: `/staff?branch=${letter}&add=1`, invite: `/staff?branch=${letter}&f=nologin`, patterns: `/patterns?branch=${letter}`,
              week: link(gs.next), sick: gs.tomorrow ? `${link(mondayOf(addDays(today, 1)))}&move=${gs.tomorrow}` : '/how#sick-tomorrow' }, t);
          return items.some((x) => !x.done) ? <GettingStarted items={items} t={t} hide={hideGettingStarted.bind(null, here)} /> : null;
        })()}

        {/* title, then one row of chips: the state of the week, and what needs a look (each chip opens its list) */}
        <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[13px] font-medium text-[#4B5A53]">{t.weekLine(isoWeek(monday), shortRange(monday, days[6], s.lang), `${branch.name}${branch.company !== branch.name ? ` · ${branch.company}` : ''}`)}</div>
            <div className="flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">{t.title}</h1><Help topic="schedule" /></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LangSwitch lang={s.lang} back={here} label={t.langLabel} act={setScheduleLang} className="" />
            {/* the clock: a small pill; its menu has the clock buttons (demonstration restaurants only) */}
            {s.demoGroup ? (
              <details className="relative">
                <summary className={`flex cursor-pointer list-none items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-semibold [&::-webkit-details-marker]:hidden ${clock.demo ? 'border-[#EBD3AE] bg-[#FFF8EC] text-[#7A4B00]' : 'border-[#C9D3CE] bg-white text-[#15201B]'}`}>
                  {clock.demo ? t.demoPill(`${dayName(today)} ${clock.label.slice(-5)}`) : t.todayPill(dayName(today))} <span aria-hidden="true" className="text-[10px]">▾</span>
                </summary>
                <form className="absolute right-0 top-full z-40 mt-1 w-[320px] rounded-lg border border-[#DCE3DF] bg-white p-3 text-sm shadow-lg">
                  <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
                  {/* a <div>, not a <p>: the "?" help button is a <details>, which a paragraph may not contain */}
                  <div className="mb-2 flex items-start text-[#4B5A53]">{clock.demo ? t.demoExplain(w8.dayLong(today)) : `${t.realExplain}${timerEnabled() ? ` ${t.remindersAuto}` : ''}`}<Help topic="clock" align="right" /></div>
                  {clock.demo ? (
                    <>
                      <div className="mb-1 text-xs font-semibold text-[#4B5A53]">{t.moveClock}</div>
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {[30, 60, 360, 1440].map((m, i) => (
                          <button key={m} formAction={moveClock.bind(null, m)} className="rounded-md border border-[#C9D3CE] px-2.5 py-1 text-xs font-semibold hover:border-[#0B6B5E]">{t.clockSteps[i]}</button>
                        ))}
                      </div>
                      <button formAction={setClockMode.bind(null, true)} className="w-full rounded-md bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white">{t.switchReal}</button>
                    </>
                  ) : (
                    <button formAction={setClockMode.bind(null, false)} className="w-full rounded-md border-[1.5px] border-[#0B6B5E] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B6B5E] hover:bg-[#E2F2EE]">{t.switchDemo}</button>
                  )}
                </form>
              </details>
            ) : (
              <span className="rounded-full border border-[#C9D3CE] bg-white px-3 py-1.5 text-sm font-semibold" title={!clock.demo && timerEnabled() ? t.remindersAuto : undefined}>
                {clock.demo ? t.demoPill(`${dayName(today)} ${clock.label.slice(-5)}`) : t.todayPill(dayName(today))}
              </span>
            )}
          </div>
        </div>
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {week?.published_at
            ? <span className={`${chip} bg-[#D7EEDF] text-[#1D6B3E]`}>{t.sent(when(week.published_at))}</span>
            : <span className={`${chip} bg-[#EEF1EF] text-[#4B5A53]`}>{week?.generated_at || shifts.length > 0 ? t.draft : t.emptyWeek}</span>}
          {shifts.length > 0 && (open > 0 || gapDays === 0) && <span className={`${chip} ${open ? 'bg-[#FDECE8] text-[#8F2414]' : 'bg-[#D7EEDF] text-[#1D6B3E]'}`}>{open ? t.openShifts(open) : t.allFilled}</span>}
          {gapDays > 0 && <a href={toggle('gaps')} aria-expanded={show === 'gaps'} className={`${chip} bg-[#FDECE8] text-[#8F2414] hover:underline`}>{t.gaps(gapDays)} {show === 'gaps' ? '▴' : '▾'}</a>}
          {sick > 0 && <span className={`${chip} bg-[#FFF1D6] text-[#7A4B00]`}>{t.sick(sick)}</span>}
          {shifts.length > 0 && (violations.length === 0
            ? <span className={`${chip} bg-[#D7EEDF] text-[#1D6B3E]`} title={t.monthAvg}>{t.rulesOk}</span>
            : <a href={toggle('warnings')} aria-expanded={show === 'warnings'} className={`${chip} hover:underline ${errors.length ? 'bg-[#FDECE8] text-[#8F2414]' : 'bg-[#FFF1D6] text-[#7A4B00]'}`}>
                {t.warnings(violations.length)}{errors.length ? ` · ${t.toFix(errors.length)}` : ''} {show === 'warnings' ? '▴' : '▾'}</a>)}
          <a href={waitingCount ? '#requests' : toggle('requests')} aria-expanded={waitingCount ? undefined : show === 'requests'}
            className={`${chip} hover:underline ${waitingCount ? 'bg-[#1F4489] text-white' : inProgress.length ? 'bg-[#E8EFFC] text-[#1F4489]' : 'bg-[#EEF1EF] text-[#4B5A53]'}`}>
            {t.requestsChip(waitingCount, inProgress.length)}{waitingCount ? '' : show === 'requests' ? ' ▴' : ' ▾'}</a>
        </div>

        {params.msg && !cover && <p className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(params.msg)}</p>}

        {/* the lists behind the chips */}
        {show === 'warnings' && violations.length > 0 && (
          <section className="mb-4">
            <div className="mb-2 flex flex-wrap items-center">
              <h2 className="font-bold">{t.warningsTitle}</h2><Help topic="warnings" />
              <span className={`ml-3 text-sm font-semibold ${errors.length ? 'text-[#8F2414]' : 'text-[#7A4B00]'}`}>{errors.length ? t.lawProblems(errors.length) : t.infoOnly}</span>
              <a href={here} className="ml-auto text-xs font-semibold text-[#4B5A53] hover:underline">{t.close}</a>
            </div>
            <RuleCards anchors lang={s.lang} violations={violations} week={isoWeek(monday)} name={(id) => { const w = who(id); return w ? `${w.full_name} ${w.code}` : undefined; }} />
          </section>
        )}
        {show === 'gaps' && gaps.length > 0 && (
          <div className="mb-4 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-4 py-2.5 text-sm text-[#8F2414]">
            <div className="flex font-semibold">{t.gapsTitle(gaps.length)}<a href={here} className="ml-auto text-xs font-semibold text-[#4B5A53] hover:underline">{t.close}</a></div>
            {gaps.map((g) => <div key={g.st.id}><b>{g.st.name}</b> {letter}-{g.st.code}: {g.days.join(', ')}</div>)}
            <div className="mt-1 text-xs">{t.gapsHint}</div>
          </div>
        )}
        {(waitingCount > 0 || show === 'requests') && requestsBox}

        {/* two or more people of one station on leave on the same day of this week */}
        {leaveClashes(shifts, workers, stations).map((c) => (
          <p key={c.day + c.station} role="alert" className="mb-2 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-4 py-2 text-sm text-[#8F2414]">
            <b>{c.station} · {dayName(c.day)}:</b> {t.leaveClash(c.names.join(t.and))}
          </p>
        ))}

        {owes && (owes.makeup_shift_id
          ? <p className="mb-4 rounded-lg border border-[#B9DEC6] bg-[#EEF8F1] px-4 py-2.5 text-sm text-[#1D6B3E]">{t.owesDone(owes.worker_name, owes.missing_hours ?? 0)}</p>
          : (
            <form className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4 text-sm">
              <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
              <div className="w-full">
                <div className="text-xs font-semibold text-[#0B6B5E]">{t.owesTitle}</div>
                <div className="text-lg font-bold">{owesText(owes.worker_name, owes.missing_hours ?? 0)}</div>
                <div className="text-xs text-[#4B5A53]">{t.owesHint(owes.worker_name)}</div>
              </div>
              <label className="text-xs font-semibold">{t.day}<input name="day" type="date" required min={today} max={monthEnd(owes.day.slice(0, 7))} className={fieldCls} /></label>
              <label className="text-xs font-semibold">{t.start}<input name="start" type="time" required defaultValue={branch.open_time} className={fieldCls} /></label>
              <button formAction={makeUp.bind(null, owes.id)} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{t.addExtra}</button>
              <a href={here} className="py-2 text-sm font-semibold text-[#4B5A53] hover:underline">{t.cancel}</a>
            </form>
          ))}

        {away.length > 0 && (
          <div className="mb-4 rounded-lg border border-[#DCE3DF] bg-white px-4 py-3 text-sm">
            <div className="mb-1 font-semibold">{t.awayTitle}</div>
            {away.map((e) => <div key={e.id}><span className="font-mono text-xs text-[#4B5A53]">{when(e.at)}</span> {plain(e.what)}</div>)}
          </div>
        )}

        {cover && <CoverPanel {...cover} letter={letter} monday={monday} msg={params.msg ? plain(params.msg) : null} />}

        {/* moving between weeks, and the buttons for this week */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {s.role === 'gm' && s.branches.length > 1 && (
            <div className="flex w-fit gap-1.5 rounded-lg bg-[#EEF1EF] p-1">
              {s.branches.map(({ letter: l }) => <a key={l} href={`/schedule?branch=${l}&week=${monday}`} className={`rounded-md px-4 py-2 text-sm font-semibold ${l === letter ? 'bg-[#15201B] text-white' : ''}`}>{t.branchTab(l)}</a>)}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 text-sm font-semibold">
            <a href={link(addDays(monday, -7))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">{t.prevWeek(isoWeek(addDays(monday, -7)))}</a>
            <a href={link(mondayOf(today))} aria-current={monday === mondayOf(today) ? 'true' : undefined}
              className={`rounded-lg border px-3 py-2 ${monday === mondayOf(today) ? 'border-[#DCE3DF] bg-[#EEF1EF] text-[#4B5A53]' : 'border-[#0B6B5E] bg-white text-[#0B6B5E]'}`}>{t.today}</a>
            <a href={link(addDays(monday, 7))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">{t.nextWeek(isoWeek(addDays(monday, 7)))}</a>
            <WeekJump current={monday} weeks={jump} label={t.goToWeek} />
          </div>
          {busyButton && <a href={busyButton} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2 text-sm font-semibold hover:border-[#0B6B5E]">{t.busyButton}</a>}
          <form className="flex rounded-lg border border-[#DCE3DF] bg-white p-0.5 text-sm font-semibold" aria-label={t.viewLabel}>
            {([[true, t.compact], [false, t.detailed]] as const).map(([c, label]) => (
              <button key={label} formAction={setScheduleView.bind(null, c, here)} aria-pressed={compact === c}
                className={`rounded-md px-3 py-1.5 ${compact === c ? 'bg-[#15201B] text-white' : 'text-[#4B5A53] hover:text-[#15201B]'}`}>{label}</button>
            ))}
          </form>
          <a href={`/schedule/print?branch=${letter}&week=${monday}`} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2 text-sm font-semibold hover:border-[#0B6B5E]">⎙ {t.printWeek}</a>
          {!week?.published_at && (
            <div className="ml-auto flex gap-2">
              <form action={generateWeek}>
                <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
                <button className="rounded-lg border border-[#0B6B5E] bg-white px-4 py-2 text-sm font-semibold text-[#0B6B5E]">{t.generate}</button>
              </form>
              {(week?.generated_at || shifts.length > 0) && (
                <form action={publishWeek}>
                  <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
                  <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{t.send(isoWeek(monday))}</button>
                </form>
              )}
            </div>
          )}
        </div>

        {busy.length > 0 && (
          <div className="mb-3 rounded-lg border border-[#EBD3AE] bg-[#FFF8EC] px-4 py-2 text-sm text-[#7A4B00]">
            <div className="flex items-center font-semibold">{t.busyTitle}<Help topic="busyDay" /></div>
            {groupBusy(busy).map((b) => (
              <div key={b.from}><b>{range(b.from, b.to)}</b> · {t.busyNeeds(needsSummary(b.needs, stations) || t.normalNumber)}{b.note ? <> · “{b.note}”</> : ''}
                {b.to >= today && <> · <a href={busyLink(b.from < today ? today : b.from, b.to)} className="font-semibold underline">{t.change}</a></>}</div>
            ))}
          </div>
        )}

        {busyOpen && (
          <form key={`${busyOpen.from}_${busyOpen.to}_${params.copy ?? ''}`} action={saveBusy} className="mb-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4 text-sm">
            <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
            <input type="hidden" name="range" value={`${busyOpen.from}_${busyOpen.to}`} />
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center text-xs font-semibold text-[#0B6B5E]">{t.busyDay}<Help topic="busyDay" /></div>
                <div className="text-lg font-bold">{range(busyOpen.from, busyOpen.to)}{busyOpen.existing ? <span className="ml-2 text-sm font-medium text-[#7A4B00]">{t.alreadyBusy}</span> : ''}</div>
                <div className="max-w-[760px] text-xs text-[#4B5A53]">{t.busyExplain}</div>
              </div>
              <a href={here} className="text-sm font-semibold text-[#4B5A53] hover:underline">{t.cancel}</a>
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold">{t.firstBusy}<input name="from" type="date" required min={today} defaultValue={busyOpen.from} className={fieldCls} /></label>
              <label className="text-xs font-semibold">{t.lastBusy}<input name="to" type="date" required min={today} defaultValue={busyOpen.to} className={fieldCls} /></label>
              <span className="pb-2 text-xs text-[#4B5A53]">{t.busyRangeHint}</span>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {stations.map((st) => (
                <label key={st.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F3F5F4] px-3 py-2">
                  <span className="font-semibold">{st.name} <span className="block text-xs font-normal text-[#6B7872]">{t.normally(st.headcount ?? 1)}</span></span>
                  <input name={`need_${st.id}`} type="number" min={1} max={50} required aria-label={t.peopleNeeded(st.name)}
                    defaultValue={(copied ?? busyOpen.existing)?.needs[st.id] ?? st.headcount ?? 1} className="w-16 rounded-md border border-[#C9D3CE] bg-white px-2 py-1 text-right text-sm" />
                </label>
              ))}
            </div>
            <label className="mt-3 block text-xs font-semibold">{t.note}
              <input name="note" maxLength={200} defaultValue={(copied ?? busyOpen.existing)?.note ?? ''} placeholder={t.notePh} className="mt-0.5 block w-full rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" />
            </label>
            {copied && <p className="mt-2 text-xs font-semibold text-[#0A5449]">{t.copiedFrom(w8.dayLong(copied.day))}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{t.saveBusy}</button>
              {busyOpen.last
                ? <button formAction={copyBusy} formNoValidate className="rounded-lg border border-[#0B6B5E] bg-white px-4 py-2 text-sm font-semibold text-[#0B6B5E]">{t.copyLast(dayName(busyOpen.last.day))}</button>
                : <span className="text-xs text-[#6B7872]">{t.noEarlier}</span>}
              {busyOpen.existing && <button formAction={removeBusy} formNoValidate className="rounded-lg border border-[#C2412C] bg-white px-4 py-2 text-sm font-semibold text-[#8F2414]">{t.backNormal}</button>}
            </div>
          </form>
        )}

        {shifts.length === 0 && !week?.published_at && (
          <form action={generateWeek} className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border-[1.5px] border-dashed border-[#0B6B5E] bg-white px-4 py-3 text-sm">
            <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
            <span><b>{t.emptyWeekText(isoWeek(monday))}</b> {t.emptyHint}</span>
            <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{t.generateN(isoWeek(monday))}</button>
          </form>
        )}

        {adding && (
          <form className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4 text-sm">
            <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
            <div className="w-full">
              <div className="text-xs font-semibold text-[#0B6B5E]">{t.addTitle}</div>
              <div className="text-lg font-bold">{adding.worker.full_name} · {dayName(adding.day)}</div>
              <div className="text-xs text-[#4B5A53]">{t.addHint}</div>
            </div>
            <label className="text-xs font-semibold">{t.station}
              <select name="station" defaultValue={adding.worker.station_id ?? ''} className={fieldCls}>
                {stations.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold">{t.start}<input name="start" type="time" required defaultValue={branch.open_time} className={fieldCls} /></label>
            <label className="text-xs font-semibold">{t.end}<input name="end" type="time" required defaultValue={branch.close_time} className={fieldCls} /></label>
            {week?.published_at && <label className="text-xs font-semibold">{t.reasonSent}<input name="reason" required className={`${fieldCls} w-64`} placeholder={t.reasonPh} /></label>}
            <button formAction={addShift.bind(null, adding.worker.id, adding.day)} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{t.addShift}</button>
            <a href={here} className="py-2 text-sm font-semibold text-[#4B5A53] hover:underline">{t.cancel}</a>
          </form>
        )}

        {moving && <MovePanel shift={moving} workers={workers} checkShifts={checkShifts} problems={violations.filter((v) => v.level === 'error' && v.worker_id === moving.worker_id && flags(v, moving.day))} letter={letter} monday={monday} published={!!week?.published_at} today={today} />}

        <ScheduleGrid stations={stations} workers={workers} shifts={shifts} branch={letter} days={days} today={today} closed={days.filter(closedDay)} busy={busy} busyHref={(d) => (d >= today ? busyLink(d) : null)} splits={splits} unavailable={avail.days} wantsExtra={avail.extra}
          violations={violations} selected={moving?.id} t={t} lang={s.lang} dayName={dayName} holidayOf={(d) => (holidayName(d) ? w8.holiday(holidayName(d)!) : null)} compact={compact} coverage={coverage} lending={lending}
          ruleHref={(key) => `${here}&show=warnings#rule-${key}`}
          moveHref={(x) => (x.worker_id && (x.kind === 'planned' || x.kind === 'leave') && x.day >= today ? `${here}&move=${x.id}` : null)}
          coverHref={(x) => `${here}&cover=${x.id}`}
          addHref={(wid, d) => (d >= today ? `${here}&add=${wid}_${d}` : null)} />
        <p className="mt-4 text-xs text-[#4B5A53]">{t.footer}</p>
      </main>
    </>
  );
}
