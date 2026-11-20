export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser, type Row } from '@/lib/db';
import { hours as worked } from '@/lib/rules/rules';
import type { Shift } from '@/components/ScheduleGrid';
import { Header } from '@/components/Header';
import { Help } from '@/components/Help';
import { Guide } from '@/components/Guide';
import { kindWord, pay, plain } from '@/lib/words';
import { LeaveForm } from '@/components/LeaveForm';
import { LEAVE_COLUMNS, hoursText, weekday, type LeaveRow } from '@/lib/leave';
import { getClock } from '@/lib/clock';
import { addDays, dayLabel, dayMonth, hm, holidayName, isoWeek, mondayOf, weekChoices, weekDays, weekRange } from '@/lib/dates';
import { WeekJump } from '@/components/WeekJump';
import { changedOn, nextShift } from '@/lib/worker';
import { answerOffer, reportSick, sendLeaveRequest } from './actions';

const time = (t: Date) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// Worker (phone layout): only their own shifts and offers come back from the database, whatever the page asks for.
// The week of today, or ?week=YYYY-MM-DD for another one.
export default async function MyWeek({ searchParams }: { searchParams: Promise<{ msg?: string; sick?: string; week?: string; request?: string }> }) {
  const s = await requireRole('worker');
  const params = await searchParams;
  const { today, now, days, me, shifts, upcoming, gone, offers, coming, requests, breaks, closedOnHolidays, span } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    const days = weekDays(mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(params.week ?? '') ? params.week! : today));
    return {
      today, days,
      now: (await q<{ t: string }>("select to_char(app_now() at time zone 'Europe/Vilnius', 'HH24:MI') as t"))[0].t,
      // for the card "Your next shift": my working shifts from yesterday on (a night shift may still be running)
      upcoming: await q<Shift>("select * from v_shifts where worker_id = $1 and day >= $2::date - 1 and kind in ('planned', 'cover', 'lent') order by day, start_time limit 8", [s.workerId, today]),
      // days of this week on which a manager took my shift away after the week was sent
      gone: await q<{ day: string; by: string; at: Date }>('select o_day::text as day, o_by as by, o_at as at from my_removed_days($1, $2)', [days[0], days[6]]),
      me: (await q('select code, full_name, station, zone, pair_slot, branch from v_workers where id = $1', [s.workerId]))[0],
      shifts: await q<Shift>('select * from v_shifts where worker_id = $1 and day between $2 and $3', [s.workerId, days[0], days[6]]),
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
  const confirming = shifts.find((x) => x.id === params.sick);
  // leave early / come late
  const mine = requests.filter((r) => r.worker_id === s.workerId);
  const asked = (shiftId: string) => mine.find((r) => r.shift_id === shiftId && r.status !== 'refused');          // my own shift, shortened or waiting
  const tookOver = (shiftId: string) => requests.find((r) => r.takeover_shift_id === shiftId && r.taker_id === s.workerId);
  const canAsk = coming.filter((x) => !asked(x.id));
  const owed = mine.filter((r) => r.status === 'approved' && r.missing === 'makeup' && !r.makeup_shift_id);
  const hm5 = (t: string) => t.slice(0, 5);
  // An offer names the whole day ("Saturday 21 November": it may be weeks away) and, when the shift is not in the
  // worker's own restaurant, which restaurant it is. "Reply by" names the day too unless it is today.
  const fullDay = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const elsewhere = (o: Row) => (o.zone[0] !== me?.branch ? (o.restaurant as string | null) ?? `branch ${o.zone[0]}` : null);
  const replyBy = (t: Date) => { const day = new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Vilnius' }); return `${time(t)} ${day === today ? 'today' : `on ${dayMonth(day)}`}`; };
  const station = (o: Row) => (o.station ?? (me?.zone === o.zone ? me?.station : null) ?? `${o.zone} station`).toLowerCase();
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const offerHours = (o: Row) => (minutes(o.end_time) - minutes(o.start_time)) / 60;
  const h = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} h`;
  // The yellow label: a manager changed this shift after the week was sent to workers. Not shown where the worker
  // asked for the change herself (leave early / come late, taking over hours): those lines explain themselves.
  const changed = (x: Shift) => (x.changed_by && x.changed_at && x.kind !== 'sick' && asked(x.id)?.status !== 'approved' && !tookOver(x.id)
    ? `Changed by ${x.changed_by} on ${changedOn(x.changed_at)}` : null);
  const next = nextShift(upcoming, today, now);
  const restaurantOf = (x: Shift) => (x.zone[0] !== me?.branch ? s.branches.find((b) => b.letter === x.zone[0])?.name ?? `branch ${x.zone[0]}` : null);
  const yellow = 'mt-1.5 inline-block rounded-md bg-[#FFF1D6] px-2 py-0.5 text-xs font-semibold text-[#7A4B00]';

  return (
    <>
      <Header session={s} current="/me" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-5">
        {params.msg && <p className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(params.msg)}</p>}

        {/* the first thing a worker wants to know: when do I work next, and where */}
        {next ? (
          <section className="mb-3 rounded-2xl bg-[#0B6B5E] px-5 py-4 text-white">
            <div className="text-[13px] font-semibold text-[#CDE9E2]">{next.when === 'now' ? 'You are at work now' : next.when === 'today' ? 'Your shift today' : next.when === 'tomorrow' ? 'Your next shift · tomorrow' : 'Your next shift'}</div>
            <div className="mt-1 text-[28px] font-bold leading-tight">{dayMonth(next.shift.day)}</div>
            <div className="text-[22px] font-semibold leading-snug">{hm(next.shift.start_time)}–{hm(next.shift.end_time)} · {next.shift.station}</div>
            {restaurantOf(next.shift) && <div className="mt-0.5 text-sm">in {restaurantOf(next.shift)}, not your own restaurant</div>}
            {next.shift.rate > 1 && <div className="mt-0.5 text-sm font-semibold">{pay(next.shift.rate)}</div>}
            {changed(next.shift) && <div><span className={yellow}>{changed(next.shift)}</span></div>}
            {!days.includes(next.shift.day) && <a href={`/me?week=${mondayOf(next.shift.day)}`} className="mt-2 inline-block text-sm font-semibold underline">Show that week</a>}
          </section>
        ) : (
          <section className="mb-3 rounded-2xl border border-dashed border-[#C9D3CE] bg-white px-5 py-4">
            <div className="text-[13px] font-semibold text-[#4B5A53]">Your next shift</div>
            <div className="mt-1 text-xl font-bold">Nothing planned yet</div>
            <p className="text-sm text-[#4B5A53]">When your manager sends the next week, your shift shows here.</p>
          </section>
        )}

        {/* the first-visit welcome comes after the next shift, so the shift is what the page opens with */}
        <Guide role="worker" />
        {offers.map((o) => (
          <div key={o.id} className="mb-3 rounded-2xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] px-4 py-3.5">
            <div className="text-xs font-semibold text-[#0B6B5E]">Shift offer · reply by {replyBy(o.expires_at)}</div>
            {o.takeover_of ? (
              <>
                <div className="mt-0.5 text-lg font-bold leading-snug">Can you do {fullDay(o.day)}, {hm(o.start_time)}–{hm(o.end_time)}, at the {station(o)}{elsewhere(o) ? ` in ${elsewhere(o)}` : ''}?</div>
                <div className="text-sm">{hoursText(offerHours(o))}. {Number(o.rate) >= 2 ? 'It’s your rest day, so double pay.' : 'It was planned in time, so normal pay.'}</div>
                <p className="mt-1 text-xs text-[#4B5A53]">You would take over from {o.takeover_of}.{elsewhere(o) ? ` ${elsewhere(o)} is another restaurant of the group, not your own; your manager agreed that you may help there.` : ''}</p>
              </>
            ) : (
              <>
                <div className="mt-0.5 text-lg font-bold leading-snug">Can you work {fullDay(o.day)}, {hm(o.start_time)}–{hm(o.end_time)}, at the {station(o)}{elsewhere(o) ? ` in ${elsewhere(o)}` : ''}?</div>
                <div className="text-sm">It is your day off, so it is <b>{pay(o.rate)}</b>{elsewhere(o) ? <>. {elsewhere(o)} is another restaurant of the group, not your own; your manager agreed that you may help there</> : ''}.</div>
                <p className="mt-2 text-xs text-[#4B5A53]">By accepting I agree in writing to work this extra shift on my day off. Saying no is free and is never counted against me.</p>
              </>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <form action={answerOffer.bind(null, o.id, true)}><button className="w-full rounded-xl bg-[#0B6B5E] py-3 text-sm font-semibold text-white">Accept</button></form>
              <form action={answerOffer.bind(null, o.id, false)}><button className="w-full rounded-xl border border-[#C9D3CE] bg-white py-3 text-sm font-semibold">Decline</button></form>
            </div>
            {o.takeover_of && <p className="mt-2 text-center text-xs text-[#4B5A53]">No reason needed.</p>}
          </div>
        ))}
        {offers.length === 0 && <p className="mb-3 text-xs text-[#4B5A53]">No offers waiting. If your manager needs an extra hand, the question shows up here.</p>}

        {confirming && (
          <div className="mb-3 rounded-2xl border-[1.5px] border-[#C2412C] bg-[#FDF3F0] px-4 py-3.5">
            <div className="font-bold">Report sick for {dayLabel(confirming.day)}?</div>
            <p className="mt-1 text-sm">No approval needed. Your manager is told at once and the shift is offered to colleagues.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <form action={reportSick.bind(null, confirming.id)}><button className="w-full rounded-xl bg-[#C2412C] py-3 text-sm font-semibold text-white">Yes, I am sick</button></form>
              <a href={`/me?week=${monday}`} className="rounded-xl border border-[#C9D3CE] bg-white py-3 text-center text-sm font-semibold">Cancel</a>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <div className="flex items-center justify-between text-xs"><span className="flex items-center font-semibold text-[#4B5A53]">Week {isoWeek(monday)} · {weekRange(monday)}<Help topic="myWeek" /></span>
            <span className="rounded-full bg-[#E2F2EE] px-2 py-px text-[11px] font-bold text-[#0A5449]">{Number.isInteger(hours) ? hours : hours.toFixed(1)} h{thisWeek ? ' this week' : ''}</span></div>
          <div className="mt-1 text-lg font-bold">{me?.full_name} <span className="font-mono text-sm font-medium text-[#4B5A53]">{me?.code}</span></div>
          <div className="text-sm text-[#4B5A53]">{me?.station}</div>
        </div>
        <ul className="mt-3.5 flex flex-col gap-2">
          {days.map((d) => {
            const sh = shifts.find((x) => x.day === d);
            const canReport = sh && sh.kind !== 'sick' && sh.kind !== 'leave' && d >= today;
            return (
              <li key={d} className={`rounded-xl border px-4 py-3 ${!sh ? 'border-dashed border-[#D5DDD9] text-[#6B7872]' : sh.kind === 'sick' ? 'border-[#EBD3AE] bg-[#FBF1E3] text-[#7A4B00]' : 'border-[#DCE3DF] bg-white'} ${d === today ? 'ring-2 ring-[#15201B]' : ''}`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{dayLabel(d)}{d === today ? ' · today' : ''}</span>
                  <span className="font-mono text-sm">{!sh ? 'Day off' : sh.kind === 'sick' ? 'sick' : sh.kind === 'leave' ? 'leave' : `${hm(sh.start_time)}–${hm(sh.end_time)}`}</span>
                </div>
                {/* a public holiday says which one it is: why the restaurant is closed, or why the day is paid double */}
                {holidayName(d) && <div className="text-xs font-semibold text-[#1F4489]">Public holiday: {holidayName(d)}{!sh && closedOnHolidays ? ' · the restaurant is closed' : ''}</div>}
                {sh && asked(sh.id)?.status === 'approved' && (() => { const r = asked(sh.id)!; return (
                  <div className="text-xs font-semibold text-[#0A5449]">{h(worked(sh))} · {r.mode === 'leave' ? 'you leave early' : 'you come late'}{r.takeover === 'none' ? ', nobody needs to take over'
                    : r.taker_name ? (r.mode === 'leave' ? `, ${r.taker_name} takes over at ${hm5(r.at_time)}` : `, ${r.taker_name} works until ${hm5(r.at_time)}`) : ', your manager is arranging the rest'}</div>
                ); })()}
                {sh && asked(sh.id)?.status === 'waiting' && <div className="text-xs text-[#7A4B00]">You asked to {asked(sh.id)!.mode === 'leave' ? 'leave' : 'start'} at {hm5(asked(sh.id)!.at_time)} · waiting for an answer</div>}
                {sh && tookOver(sh.id) && <div className="text-xs font-semibold text-[#0A5449]">{h(worked(sh))} · {sh.rate >= 2 ? 'double pay' : 'normal pay'} · you take over from {tookOver(sh.id)!.worker_name}</div>}
                {sh && !tookOver(sh.id) && (sh.zone !== me?.zone || sh.kind !== 'planned') && sh.kind !== 'sick' && sh.kind !== 'leave' && <div className="text-xs text-[#4B5A53]">{[sh.zone, kindWord(sh.kind)].filter(Boolean).join(' · ')}</div>}
                {sh && !tookOver(sh.id) && sh.rate > 1 && sh.kind !== 'sick' && sh.kind !== 'leave' && <div className="text-xs font-semibold text-[#1F4489]">{pay(sh.rate)}</div>}
                {sh && changed(sh) && <div><span className={yellow}>{changed(sh)}</span></div>}
                {!sh && gone.filter((g) => g.day === d).map((g) => <div key={g.day}><span className={yellow}>Changed by {g.by} on {changedOn(g.at)} · you are not planned on this day any more</span></div>)}
                {canReport && <a href={`/me?week=${monday}&sick=${sh.id}`} className="mt-1 inline-block text-xs font-semibold text-[#8F2414] hover:underline">I am sick</a>}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex justify-center">
          <WeekJump current={monday} weeks={weekChoices([addDays(today, -28), monday, span.first ?? today].sort()[0], [addDays(today, 84), monday, span.last ?? today].sort().reverse()[0])
            .map((w) => ({ monday: w.monday, month: w.month, href: `/me?week=${w.monday}`, label: `Week ${w.week} · ${w.range}${w.monday === mondayOf(today) ? ' · this week' : ''}` }))} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold">
          <a href={`/me?week=${addDays(monday, -7)}`} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">← Week {isoWeek(addDays(monday, -7))}</a>
          {!thisWeek && <a href="/me" className="rounded-lg border border-[#0B6B5E] bg-white px-3 py-2 text-[#0B6B5E]">This week</a>}
          <a href={`/me?week=${addDays(monday, 7)}`} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">Week {isoWeek(addDays(monday, 7))} →</a>
        </div>
        <section id="requests" className="mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">Requests</h2>
            {params.request !== 'leave' && <a href={`/me?week=${monday}&request=leave#requests`} className="rounded-lg border border-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-[#0B6B5E]">Leave early or come late</a>}
          </div>
          {owed.map((r) => <p key={r.id} className="mt-2 rounded-lg bg-[#FFF8EC] px-3 py-2 text-sm text-[#7A4B00]">You still owe {hoursText(r.missing_hours ?? 0)} this month. Your manager will pick a day with you.</p>)}
          {params.request === 'leave' && (canAsk.length
            ? <LeaveForm action={sendLeaveRequest} breaks={breaks} cancelHref={`/me?week=${monday}`}
                shifts={canAsk.map((x) => ({ id: x.id, day: x.day, start: hm5(x.start_time), end: hm5(x.end_time), label: `${weekday(x.day)} ${dayLabel(x.day).replace(/^\w+ /, '')} · ${hm5(x.start_time)}–${hm5(x.end_time)}` }))} />
            : <p className="mt-2 text-sm text-[#4B5A53]">You have no coming shifts to change. When your next week is planned, you can ask here.</p>)}
          {mine.length === 0 && params.request !== 'leave' && <p className="mt-2 text-sm text-[#4B5A53]">No requests yet. Need to leave early or come late one day? Ask here — you don’t need to find anyone to replace you.</p>}
          <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
            {mine.slice(0, 6).map((r) => (
              <li key={r.id} className="py-2">
                <div className="font-semibold">{r.mode === 'leave' ? 'Leave' : 'Start'} at {hm5(r.at_time)} on {weekday(r.day)} {dayLabel(r.day).replace(/^\w+ /, '')}</div>
                <div className={r.status === 'approved' ? 'text-[#1D6B3E]' : r.status === 'refused' ? 'text-[#8F2414]' : 'text-[#7A4B00]'}>
                  {r.status === 'waiting' ? 'Waiting for your manager’s answer.'
                    : r.status === 'refused' ? `Your manager said no${r.comment ? `: “${r.comment}”` : '.'}`
                    : `Yes. ${r.takeover === 'none' ? 'Nobody needs to take over.' : r.taker_name ? `${r.taker_name} takes the other hours.` : 'Your manager is arranging the other hours.'}`}
                </div>
              </li>
            ))}
          </ul>
        </section>
        <p className="mt-4 text-xs text-[#4B5A53]">You only see your own shifts and offers. Messages from your manager are in Inbox, at the top.</p>
      </main>
    </>
  );
}
