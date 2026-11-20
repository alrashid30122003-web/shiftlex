export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { asUser, type Row } from '@/lib/db';
import { hours as worked } from '@/lib/rules/rules';
import type { Shift } from '@/components/ScheduleGrid';
import { Header } from '@/components/Header';
import { Guide } from '@/components/Guide';
import { LangSwitch } from '@/components/LangSwitch';
import { plain } from '@/lib/words';
import { LeaveForm } from '@/components/LeaveForm';
import { LEAVE_COLUMNS, type LeaveRow } from '@/lib/leave';
import { getClock } from '@/lib/clock';
import { addDays, hm, holidayName, isoWeek, mondayOf, weekChoices, weekDays } from '@/lib/dates';
import { WeekJump } from '@/components/WeekJump';
import { monthSoFar, nextShift, payReason } from '@/lib/worker';
import { texts } from '@/lib/worker-texts';
import { answerOffer, reportSickDays, sendLeaveRequest } from './actions';

const time = (t: Date) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
const isoDay = (t: Date | string) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Vilnius' });
const minutes = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));

// The worker's page, made for a phone: the next shift first, then offers, the week, the month and requests.
// Only her own shifts and offers come back from the database, whatever the page asks for.
// Every text comes from src/lib/worker-texts.ts in her language. The week of today, or ?week=YYYY-MM-DD.
export default async function MyWeek({ searchParams }: { searchParams: Promise<{ msg?: string; sick?: string; week?: string; request?: string }> }) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const params = await searchParams;
  const { today, now, days, me, shifts, upcoming, gone, monthShifts, offers, coming, requests, breaks, closedOnHolidays, span } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    const days = weekDays(mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(params.week ?? '') ? params.week! : today));
    return {
      today, days,
      now: (await q<{ t: string }>("select to_char(app_now() at time zone 'Europe/Vilnius', 'HH24:MI') as t"))[0].t,
      me: (await q('select code, full_name, station, zone, pair_slot, branch from v_workers where id = $1', [s.workerId]))[0],
      shifts: await q<Shift>('select * from v_shifts where worker_id = $1 and day between $2 and $3', [s.workerId, days[0], days[6]]),
      // for the card "Your next shift" and for "I'm sick": my working shifts from yesterday on (a night shift may still be running)
      upcoming: await q<Shift>("select * from v_shifts where worker_id = $1 and day >= $2::date - 1 and kind in ('planned', 'cover', 'lent') order by day, start_time limit 10", [s.workerId, today]),
      // days of this week on which a manager took my shift away after the week was sent
      gone: await q<{ day: string; by: string; at: Date }>('select o_day::text as day, o_by as by, o_at as at from my_removed_days($1, $2)', [days[0], days[6]]),
      // my shifts of the month of today, for "November so far"
      monthShifts: await q<Shift>("select * from v_shifts where worker_id = $1 and to_char(day, 'YYYY-MM') = $2", [s.workerId, today.slice(0, 7)]),
      offers: await q(`select o.*, (select st.name from stations st join branches b on b.id = st.branch_id where b.letter || '-' || st.code = o.zone) as station,
                         (select b.name from branches b where b.letter = left(o.zone, 1)) as restaurant
                       from offers o where o.worker_id = $1 and o.status = 'pending' order by o.day`, [s.workerId]),
      // for "Leave early or come late": my coming ordinary shifts, my requests (asked by me, or hours I took over), the branch's breaks
      coming: await q<Shift>("select * from v_shifts where worker_id = $1 and kind = 'planned' and day >= $2 and end_time > start_time order by day limit 30", [s.workerId, today]),
      requests: await q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where (worker_id = $1 or taker_id = $1) and day >= $2::date - 31 order by day desc`, [s.workerId, today]),
      breaks: (await q('select b.break_rule from branches b join workers w on w.branch_id = b.id where w.id = $1', [s.workerId]))[0]?.break_rule ?? null,
      // my first and last shift, for the "go to week" list
      span: (await q<{ first: string | null; last: string | null }>('select min(day)::text as first, max(day)::text as last from v_shifts where worker_id = $1', [s.workerId]))[0],
      closedOnHolidays: Boolean((await q('select b.closed_on_holidays from branches b join workers w on w.branch_id = b.id where w.id = $1', [s.workerId]))[0]?.closed_on_holidays),
    };
  });
  const monday = days[0], thisWeek = days.includes(today);
  const hours = shifts.filter((x) => x.kind !== 'sick' && x.kind !== 'leave').reduce((h, x) => h + worked(x), 0);
  // leave early / come late
  const mine = requests.filter((r) => r.worker_id === s.workerId);
  const asked = (shiftId: string) => mine.find((r) => r.shift_id === shiftId && r.status !== 'refused');          // my own shift, shortened or waiting
  const tookOver = (shiftId: string) => requests.find((r) => r.takeover_shift_id === shiftId && r.taker_id === s.workerId);
  const canAsk = coming.filter((x) => !asked(x.id));
  const owed = mine.filter((r) => r.status === 'approved' && r.missing === 'makeup' && !r.makeup_shift_id);
  const hm5 = (x: string) => x.slice(0, 5);
  const elsewhere = (o: Row) => (o.zone[0] !== me?.branch ? (o.restaurant as string | null) ?? `branch ${o.zone[0]}` : null);
  const replyBy = (at: Date) => `${time(at)} ${isoDay(at) === today ? t.today : t.on(t.day(isoDay(at)))}`;
  const stationName = (name: string) => (t.lang === 'en' ? name.toLowerCase() : name);
  const station = (o: Row) => stationName(o.station ?? (me?.zone === o.zone ? me?.station : null) ?? `${o.zone}`);
  const span2 = (x: { start_time: string; end_time: string }) => `${hm(x.start_time)}–${hm(x.end_time)}`;
  const offerSpan = (o: Row) => `${hm(o.start_time)}–${hm(o.end_time)}`;
  // The yellow label: a manager changed this shift after the week was sent to workers. Not shown where the worker asked
  // for the change herself (leave early, holiday, taking over hours): those lines explain themselves.
  const changed = (x: Shift) => (x.changed_by && x.changed_at && x.kind !== 'sick' && x.kind !== 'leave' && asked(x.id)?.status !== 'approved' && !tookOver(x.id)
    ? t.changedBy(x.changed_by, t.dateOnly(isoDay(x.changed_at))) : null);
  const next = nextShift(upcoming, today, now);
  const restaurantOf = (x: Shift) => (x.zone[0] !== me?.branch ? s.branches.find((b) => b.letter === x.zone[0])?.name ?? `branch ${x.zone[0]}` : null);
  const yellow = 'mt-1.5 inline-block rounded-md bg-[#FFF1D6] px-2 py-0.5 text-xs font-semibold text-[#7A4B00]';
  // "I'm sick": my working days from today, a week ahead at most; the one that was pressed (or the next shift) is ticked
  const sickable = upcoming.filter((x) => x.day >= today && x.day <= addDays(today, 7));
  const choosingSick = Boolean(params.sick);
  const ticked = sickable.find((x) => x.id === params.sick)?.id ?? sickable[0]?.id;
  // pay explained
  const why = (x: Shift) => {
    const r = payReason(x, holidayName(x.day), Boolean(tookOver(x.id)));
    return !r ? null : r.why === 'holiday' ? t.whyHoliday(t.dayLong(x.day), t.holiday(r.holiday)) : r.why === 'dayOff' ? t.whyDayOff : t.whyOther;
  };
  const month = monthSoFar(monthShifts, today.slice(0, 7), today);
  const bigButton = 'flex min-h-[48px] items-center justify-center rounded-xl border border-[#0B6B5E] bg-white px-3 text-center text-sm font-semibold text-[#0B6B5E]';

  return (
    <>
      <Header session={s} current="/me" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <LangSwitch lang={s.lang} back="/me" label={t.languageLabel} />
        {params.msg && <p role="status" className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(params.msg)}</p>}

        {/* the first thing a worker wants to know: when do I work next, and where */}
        {next ? (
          <section className="mb-3 rounded-2xl bg-[#0B6B5E] px-5 py-4 text-white">
            <div className="text-[13px] font-semibold text-[#CDE9E2]">{next.when === 'now' ? t.nextNow : next.when === 'today' ? t.nextToday : next.when === 'tomorrow' ? t.nextTomorrow : t.next}</div>
            <div className="mt-1 text-[28px] font-bold leading-tight">{t.day(next.shift.day)}</div>
            <div className="text-[22px] font-semibold leading-snug">{span2(next.shift)} · {next.shift.station}</div>
            {restaurantOf(next.shift) && <div className="mt-0.5 text-sm">{t.elsewhere(restaurantOf(next.shift)!)}</div>}
            {Number(next.shift.rate) > 1 && <div className="mt-0.5 text-sm font-semibold">{t.pay(Number(next.shift.rate))}</div>}
            {changed(next.shift) && <div><span className={yellow}>{changed(next.shift)}</span></div>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {sickable.length > 0 && !choosingSick && <a href={`/me?week=${monday}&sick=choose#sick`} className="inline-flex min-h-[44px] items-center rounded-xl bg-white px-4 text-sm font-bold text-[#8F2414]">{t.sickButton}</a>}
              {!days.includes(next.shift.day) && <a href={`/me?week=${mondayOf(next.shift.day)}`} className="text-sm font-semibold underline">{t.showThatWeek}</a>}
            </div>
          </section>
        ) : (
          <section className="mb-3 rounded-2xl border border-dashed border-[#C9D3CE] bg-white px-5 py-4">
            <div className="text-[13px] font-semibold text-[#4B5A53]">{t.next}</div>
            <div className="mt-1 text-xl font-bold">{t.nothingPlanned}</div>
            <p className="text-sm text-[#4B5A53]">{t.nothingPlannedHint}</p>
          </section>
        )}

        {/* "I'm sick": tick the days, one button. No reason is asked, so nobody can see one. */}
        {choosingSick && (
          <form id="sick" action={reportSickDays} className="mb-3 rounded-2xl border-[1.5px] border-[#C2412C] bg-[#FDF3F0] px-4 py-3.5">
            <div className="text-lg font-bold">{t.sickTitle}</div>
            {sickable.length === 0 ? <p className="mt-1 text-sm">{t.sickNoShifts}</p> : (
              <>
                <p className="mt-0.5 text-sm text-[#4B5A53]">{t.sickHint}</p>
                <div className="mt-2 grid gap-1.5">
                  {sickable.map((x) => (
                    <label key={x.id} className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-[#E8B4A8] bg-white px-3 text-sm font-semibold">
                      <input type="checkbox" name="shift" value={x.id} defaultChecked={x.id === ticked} className="h-5 w-5 shrink-0 accent-[#C2412C]" />
                      <span>{t.day(x.day)}{x.day === today ? t.todayMark : ''} · <span className="font-mono font-normal">{span2(x)}</span></span>
                    </label>
                  ))}
                </div>
              </>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              {sickable.length > 0 && <button className="min-h-[48px] rounded-xl bg-[#C2412C] text-sm font-semibold text-white">{t.sickSend}</button>}
              <a href={`/me?week=${monday}`} className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#C9D3CE] bg-white text-sm font-semibold">{t.cancel}</a>
            </div>
            <p className="mt-2 text-xs text-[#6B7872]">{t.sickDoctor}</p>
          </form>
        )}

        {/* the first-visit welcome comes after the next shift, so the shift is what the page opens with */}
        <Guide role="worker" lang={s.lang} />

        {offers.map((o) => (
          <div key={o.id} className="mb-3 rounded-2xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] px-4 py-3.5">
            <div className="text-xs font-semibold text-[#0B6B5E]">{t.offerHead(replyBy(o.expires_at))}</div>
            {o.takeover_of ? (
              <>
                <div className="mt-0.5 text-lg font-bold leading-snug">{t.canYouDo(t.dayLong(o.day), offerSpan(o), station(o), elsewhere(o))}</div>
                <div className="text-sm">{t.hours((minutes(o.end_time) - minutes(o.start_time)) / 60)}. {Number(o.rate) >= 2 ? t.takeoverDouble : t.takeoverNormal}</div>
                <p className="mt-1 text-xs text-[#4B5A53]">{t.takeOverFrom(o.takeover_of)}{elsewhere(o) ? ` ${t.otherRestaurant(elsewhere(o)!)}` : ''}</p>
              </>
            ) : (
              <>
                <div className="mt-0.5 text-lg font-bold leading-snug">{t.canYouWork(t.dayLong(o.day), offerSpan(o), station(o), elsewhere(o))}</div>
                <div className="text-sm">{t.dayOffSo} <b>{t.pay(Number(o.rate))}</b>.{elsewhere(o) ? ` ${t.otherRestaurant(elsewhere(o)!)}` : ''}</div>
                <p className="mt-2 text-xs text-[#4B5A53]">{t.consent}</p>
              </>
            )}
            {/* the two answers look the same size and weight: declining must be as easy as accepting */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <form action={answerOffer.bind(null, o.id, true)}><button className="min-h-[48px] w-full rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white">{t.accept}</button></form>
              <form action={answerOffer.bind(null, o.id, false)}><button className="min-h-[48px] w-full rounded-xl border-[1.5px] border-[#0B6B5E] bg-white text-sm font-semibold text-[#0B6B5E]">{t.decline}</button></form>
            </div>
            <p className="mt-2 text-center text-sm font-medium text-[#0A5449]">{t.sayingNo}</p>
          </div>
        ))}
        {offers.length === 0 && <p className="mb-3 text-xs text-[#4B5A53]">{t.noOffers}</p>}

        <div className="rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs"><span className="font-semibold text-[#4B5A53]">{t.week(isoWeek(monday), `${t.dateOnly(monday)} – ${t.dateOnly(days[6])}`)}</span>
            <span className="whitespace-nowrap rounded-full bg-[#E2F2EE] px-2 py-px text-[11px] font-bold text-[#0A5449]">{t.thisWeekHours(hours, thisWeek)}</span></div>
          <div className="mt-1 text-lg font-bold">{me?.full_name} <span className="text-xs font-normal text-[#6B7872]">{me?.code}</span></div>
          <div className="text-sm text-[#4B5A53]">{me?.station}</div>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {days.map((d) => {
            const sh = shifts.find((x) => x.day === d);
            const works = sh && sh.kind !== 'sick' && sh.kind !== 'leave' ? sh : null;
            return (
              <li key={d} className={`rounded-xl border px-4 py-3 ${!sh ? 'border-dashed border-[#D5DDD9] text-[#6B7872]' : sh.kind === 'sick' ? 'border-[#EBD3AE] bg-[#FBF1E3] text-[#7A4B00]' : sh.kind === 'leave' ? 'border-[#C4D4F2] bg-[#F3F7FE] text-[#1F4489]' : 'border-[#DCE3DF] bg-white'} ${d === today ? 'ring-2 ring-[#15201B]' : ''}`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{t.dayShort(d)}{d === today ? t.todayMark : ''}</span>
                  <span className={works ? 'font-mono text-sm' : 'text-sm font-semibold'}>{!sh ? t.dayOff : sh.kind === 'sick' ? t.sick : sh.kind === 'leave' ? t.holidayDay : span2(sh)}</span>
                </div>
                {/* a public holiday says which one it is: why the restaurant is closed, or why the day is paid double */}
                {holidayName(d) && <div className="text-xs font-semibold text-[#1F4489]">{t.publicHoliday(t.holiday(holidayName(d)!))}{!sh && closedOnHolidays ? t.closed : ''}</div>}
                {sh && asked(sh.id)?.status === 'approved' && (() => { const r = asked(sh.id)!; return (
                  <div className="text-xs font-semibold text-[#0A5449]">{t.hours(worked(sh))} · {r.mode === 'leave' ? t.youLeaveEarly : t.youComeLate}{r.takeover === 'none' ? t.nobodyTakesOver
                    : r.taker_name ? (r.mode === 'leave' ? t.takesOverAt(r.taker_name, hm5(r.at_time)) : t.worksUntil(r.taker_name, hm5(r.at_time))) : t.managerArranges}</div>
                ); })()}
                {sh && asked(sh.id)?.status === 'waiting' && <div className="text-xs text-[#7A4B00]">{t.askedTo(asked(sh.id)!.mode === 'leave', hm5(asked(sh.id)!.at_time))}</div>}
                {sh && tookOver(sh.id) && <div className="text-xs font-semibold text-[#0A5449]">{t.hours(worked(sh))} · {t.youTakeOverFrom(tookOver(sh.id)!.worker_name)}</div>}
                {works && !tookOver(works.id) && (restaurantOf(works) || t.kind(works.kind)) && <div className="text-xs text-[#4B5A53]">{[t.kind(works.kind), restaurantOf(works) && t.elsewhere(restaurantOf(works)!)].filter(Boolean).join(' · ')}</div>}
                {/* extra pay always says why, in one sentence; the law is the small grey line */}
                {works && why(works) && (
                  <details className="mt-0.5 text-xs">
                    <summary className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 font-semibold text-[#1F4489]">{t.pay(Number(works.rate))} · <span className="underline">{t.why}</span></summary>
                    <p className="text-sm text-[#15201B]">{why(works)}</p>
                    <p className="text-[11px] text-[#6B7872]">{t.lawPay}</p>
                  </details>
                )}
                {sh && changed(sh) && <div><span className={yellow}>{changed(sh)}</span></div>}
                {!sh && gone.filter((g) => g.day === d).map((g) => <div key={g.day}><span className={yellow}>{t.changedBy(g.by, t.dateOnly(isoDay(g.at)))} · {t.notPlannedAnyMore}</span></div>)}
                {works && d >= today && <a href={`/me?week=${monday}&sick=${works.id}#sick`} className="mt-1 inline-flex min-h-[36px] items-center text-sm font-semibold text-[#8F2414] underline">{t.sickButton}</a>}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex justify-center">
          <WeekJump current={monday} weeks={weekChoices([addDays(today, -28), monday, span.first ?? today].sort()[0], [addDays(today, 84), monday, span.last ?? today].sort().reverse()[0])
            .map((w) => ({ monday: w.monday, month: `${t.month(w.monday.slice(0, 7))} ${w.monday.slice(0, 4)}`, href: `/me?week=${w.monday}`,
              label: `${t.week(w.week, `${t.dateOnly(w.monday)} – ${t.dateOnly(addDays(w.monday, 6))}`)}${w.monday === mondayOf(today) ? t.thisWeekMark : ''}` }))} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold">
          <a href={`/me?week=${addDays(monday, -7)}`} className="flex min-h-[44px] items-center rounded-lg border border-[#DCE3DF] bg-white px-3">{t.prevWeek(isoWeek(addDays(monday, -7)))}</a>
          {!thisWeek && <a href="/me" className="flex min-h-[44px] items-center rounded-lg border border-[#0B6B5E] bg-white px-3 text-[#0B6B5E]">{t.thisWeek}</a>}
          <a href={`/me?week=${addDays(monday, 7)}`} className="flex min-h-[44px] items-center rounded-lg border border-[#DCE3DF] bg-white px-3">{t.nextWeek(isoWeek(addDays(monday, 7)))}</a>
        </div>

        {/* the month in one sentence: hours so far and how many of them pay double */}
        <section className="mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <div className="text-base font-bold">{t.monthSoFar(t.month(today.slice(0, 7)), month.hours, month.double)}</div>
          {month.planned > 0 && <div className="text-sm text-[#4B5A53]">{t.monthStillPlanned(month.planned)}</div>}
          <p className="mt-1 text-[11px] text-[#6B7872]">{t.monthNote}</p>
        </section>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link href="/papers" className={bigButton}>{t.papersBtn}</Link>
          <Link href="/holiday" className={bigButton}>{t.holidayBtn}</Link>
        </div>

        <section id="requests" className="mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">{t.requests}</h2>
            {params.request !== 'leave' && <a href={`/me?week=${monday}&request=leave#requests`} className="inline-flex min-h-[40px] items-center rounded-lg border border-[#0B6B5E] px-3 text-xs font-semibold text-[#0B6B5E]">{t.leaveEarlyBtn}</a>}
          </div>
          {owed.map((r) => <p key={r.id} className="mt-2 rounded-lg bg-[#FFF8EC] px-3 py-2 text-sm text-[#7A4B00]">{t.stillOwe(t.hours(r.missing_hours ?? 0))}</p>)}
          {params.request === 'leave' && (canAsk.length
            ? <LeaveForm action={sendLeaveRequest} breaks={breaks} cancelHref={`/me?week=${monday}`} lang={s.lang}
                shifts={canAsk.map((x) => ({ id: x.id, day: x.day, start: hm5(x.start_time), end: hm5(x.end_time), label: `${t.day(x.day)} · ${hm5(x.start_time)}–${hm5(x.end_time)}` }))} />
            : <p className="mt-2 text-sm text-[#4B5A53]">{t.noComingShifts}</p>)}
          {mine.length === 0 && params.request !== 'leave' && <p className="mt-2 text-sm text-[#4B5A53]">{t.noRequests}</p>}
          <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
            {mine.slice(0, 6).map((r) => (
              <li key={r.id} className="py-2">
                <div className="font-semibold">{t.leaveAt(r.mode === 'leave', hm5(r.at_time), t.day(r.day))}</div>
                <div className={r.status === 'approved' ? 'text-[#1D6B3E]' : r.status === 'refused' ? 'text-[#8F2414]' : 'text-[#7A4B00]'}>
                  {r.status === 'waiting' ? t.waitingAnswer
                    : r.status === 'refused' ? t.saidNo(r.comment)
                    : `${t.saidYes} ${r.takeover === 'none' ? t.yesNobody : r.taker_name ? t.yesTaker(r.taker_name) : t.yesArranging}`}
                </div>
              </li>
            ))}
          </ul>
        </section>
        <p className="mt-4 text-xs text-[#4B5A53]">{t.onlyYours}</p>
      </main>
    </>
  );
}
