export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { hours as worked } from '@/lib/rules/rules';
import type { Shift } from '@/components/ScheduleGrid';
import { Header } from '@/components/Header';
import { getClock } from '@/lib/clock';
import { addDays, dayLabel, hm, isoWeek, mondayOf, weekDays, weekRange } from '@/lib/dates';
import { answerOffer, reportSick } from './actions';

const time = (t: Date) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// Worker (phone layout): only their own shifts and offers come back from the database, whatever the page asks for.
// The week of today, or ?week=YYYY-MM-DD for another one.
export default async function MyWeek({ searchParams }: { searchParams: Promise<{ msg?: string; sick?: string; week?: string }> }) {
  const s = await requireRole('worker');
  const params = await searchParams;
  const { today, days, me, shifts, offers } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    const days = weekDays(mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(params.week ?? '') ? params.week! : today));
    return {
      today, days,
      me: (await q('select code, full_name, station, zone, pair_slot, branch from v_workers where id = $1', [s.workerId]))[0],
      shifts: await q<Shift>('select * from v_shifts where worker_id = $1 and day between $2 and $3', [s.workerId, days[0], days[6]]),
      offers: await q("select * from offers where worker_id = $1 and status = 'pending' order by day", [s.workerId]),
    };
  });
  const monday = days[0], thisWeek = days.includes(today);
  const hours = shifts.filter((x) => x.kind !== 'sick' && x.kind !== 'leave').reduce((h, x) => h + worked(x), 0);
  const confirming = shifts.find((x) => x.id === params.sick);

  return (
    <>
      <Header session={s} current="/me" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-5">
        {params.msg && <p className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{params.msg}</p>}

        {offers.map((o) => (
          <div key={o.id} className="mb-3 rounded-2xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] px-4 py-3.5">
            <div className="text-xs font-semibold text-[#0B6B5E]">Shift offer · reply by {time(o.expires_at)}</div>
            <div className="mt-0.5 text-lg font-bold">{o.zone} · {dayLabel(o.day)} · {hm(o.start_time)}–{hm(o.end_time)}</div>
            <div className="text-sm">It is your rest day, so it is paid <b>{o.rate}×</b>{o.zone[0] !== me?.branch ? <> · in branch {o.zone[0]} (lent, your manager approved)</> : ''}.</div>
            <p className="mt-2 text-xs text-[#4B5A53]">By accepting I agree in writing to work this extra shift on my rest day. Declining is free and is never counted against me.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <form action={answerOffer.bind(null, o.id, true)}><button className="w-full rounded-xl bg-[#0B6B5E] py-3 text-sm font-semibold text-white">Accept</button></form>
              <form action={answerOffer.bind(null, o.id, false)}><button className="w-full rounded-xl border border-[#C9D3CE] bg-white py-3 text-sm font-semibold">Decline</button></form>
            </div>
          </div>
        ))}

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
          <div className="flex items-center justify-between text-xs"><span className="font-semibold text-[#4B5A53]">Week {isoWeek(monday)} · {weekRange(monday)}</span>
            <span className="rounded-full bg-[#E2F2EE] px-2 py-px text-[11px] font-bold text-[#0A5449]">{Number.isInteger(hours) ? hours : hours.toFixed(1)} h{thisWeek ? ' this week' : ''}</span></div>
          <div className="mt-1 text-lg font-bold">{me?.full_name} <span className="font-mono text-sm font-medium text-[#4B5A53]">{me?.code}</span></div>
          <div className="text-sm text-[#4B5A53]">{me?.station} · zone {me?.zone}</div>
        </div>
        <ul className="mt-3.5 flex flex-col gap-2">
          {days.map((d) => {
            const sh = shifts.find((x) => x.day === d);
            const canReport = sh && sh.kind !== 'sick' && sh.kind !== 'leave' && d >= today;
            return (
              <li key={d} className={`rounded-xl border px-4 py-3 ${!sh ? 'border-dashed border-[#D5DDD9] text-[#6B7872]' : sh.kind === 'sick' ? 'border-[#EBD3AE] bg-[#FBF1E3] text-[#7A4B00]' : 'border-[#DCE3DF] bg-white'} ${d === today ? 'ring-2 ring-[#15201B]' : ''}`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{dayLabel(d)}{d === today ? ' · today' : ''}</span>
                  <span className="font-mono text-sm">{!sh ? 'Rest day' : sh.kind === 'sick' ? 'sick' : sh.kind === 'leave' ? 'leave' : `${hm(sh.start_time)}–${hm(sh.end_time)}${sh.rate > 1 ? ` · ${sh.rate}×` : ''}`}</span>
                </div>
                {sh && (sh.zone !== me?.zone || sh.kind !== 'planned') && sh.kind !== 'sick' && sh.kind !== 'leave' && <div className="text-xs text-[#4B5A53]">{sh.zone} · {sh.kind}</div>}
                {canReport && <a href={`/me?week=${monday}&sick=${sh.id}`} className="mt-1 inline-block text-xs font-semibold text-[#8F2414] hover:underline">I am sick</a>}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex items-center justify-between gap-2 text-sm font-semibold">
          <a href={`/me?week=${addDays(monday, -7)}`} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">← Week {isoWeek(addDays(monday, -7))}</a>
          {!thisWeek && <a href="/me" className="rounded-lg border border-[#0B6B5E] bg-white px-3 py-2 text-[#0B6B5E]">This week</a>}
          <a href={`/me?week=${addDays(monday, 7)}`} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">Week {isoWeek(addDays(monday, 7))} →</a>
        </div>
        <p className="mt-4 text-xs text-[#4B5A53]">This is the same website as the manager&apos;s, shown in the worker layout. Only your own shifts and offers are returned by the database. Messages: Inbox at the top.</p>
      </main>
    </>
  );
}
