export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import type { Shift } from '@/components/ScheduleGrid';
import { Header } from '@/components/Header';
import { LangSwitch } from '@/components/LangSwitch';
import { WorkerTabs } from '@/components/WorkerTabs';
import { HolidayForm } from '@/components/HolidayForm';
import { LeaveForm } from '@/components/LeaveForm';
import { SwapForm } from '@/components/SwapForm';
import { DataForm } from '@/components/DataForm';
import { getClock } from '@/lib/clock';
import { loadMyHoliday } from '@/lib/holiday';
import { loadMyRequests } from '@/lib/requests';
import { LEAVE_COLUMNS, type LeaveRow } from '@/lib/leave';
import { texts } from '@/lib/worker-texts';
import { plain } from '@/lib/words';
import { sendHolidayRequest, sendLeaveRequest } from '@/app/me/actions';
import { answerIncomingSwap, sendData, sendDays, sendSwap } from './actions';

const FORMS = ['holiday', 'leave', 'swap', 'days', 'data'] as const;
type Form = (typeof FORMS)[number];

// The worker's "Requests" tab (phone). Exactly five kinds of request:
//   holiday (paid or unpaid) · leave early / come late · swap a shift · days I can't work · certificate or my details.
// On top: a colleague's question to swap with her (answered here). Then "What would you like to ask?" with the five
// choices (?form=…), the chosen form, and one list of all her requests with the answers.
export default async function Requests({ searchParams }: { searchParams: Promise<{ msg?: string; form?: string }> }) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const { msg, form: asked } = await searchParams;
  const form: Form | null = FORMS.includes(asked as Form) ? (asked as Form) : null;
  const { today, h, coming, leaves, breaks, r } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    return {
      today,
      h: await loadMyHoliday(q, s.workerId!, today),
      // my coming ordinary shifts (what can be shortened), my requests to leave early / come late, the branch's breaks
      coming: await q<Shift>("select * from v_shifts where worker_id = $1 and kind = 'planned' and day >= $2 and end_time > start_time order by day limit 30", [s.workerId, today]),
      leaves: await q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where worker_id = $1 and day >= $2::date - 31 order by day desc`, [s.workerId, today]),
      breaks: (await q('select b.break_rule from branches b join workers w on w.branch_id = b.id where w.id = $1', [s.workerId]))[0]?.break_rule ?? null,
      r: await loadMyRequests(q, s.workerId!, today),
    };
  });
  const hm5 = (x: string) => x.slice(0, 5);
  const canAsk = coming.filter((x) => !leaves.some((l) => l.shift_id === x.id && l.status !== 'refused'));
  const owed = leaves.filter((l) => l.status === 'approved' && l.missing === 'makeup' && !l.makeup_shift_id);
  const box = 'rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5';
  const tone = { waiting: 'bg-[#FFF1D6] text-[#7A4B00]', approved: 'bg-[#D7EEDF] text-[#1D6B3E]', refused: 'bg-[#FDECE8] text-[#8F2414]' } as const;
  const badge = (text: string, kind: keyof typeof tone) => <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${tone[kind]}`}>{text}</span>;
  const range = (a: string, b: string) => t.range(a, b);
  const choices: { key: Form; label: string }[] = [
    { key: 'holiday', label: t.kHoliday }, { key: 'leave', label: t.kLeave }, { key: 'swap', label: t.kSwap }, { key: 'days', label: t.kDays }, { key: 'data', label: t.kData },
  ];
  const listed = h.requests.length + leaves.length + r.swaps.filter((x) => !(x.colleague_id === s.workerId && x.status === 'asked')).length + r.days.length + r.data.length;

  return (
    <>
      <Header session={s} current="/requests" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <LangSwitch lang={s.lang} back="/requests" label={t.languageLabel} />
        <h1 className="text-2xl font-bold">{t.requests}</h1>
        {msg && <p role="status" className="mt-2 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(msg)}</p>}

        {/* a colleague asks to swap with her: answered here, both buttons the same size */}
        {r.incoming.map((x) => (
          <section key={x.id} id="incoming" className="mt-3 scroll-mt-4 rounded-2xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] px-4 py-3.5">
            <div className="text-lg font-bold leading-snug">{t.incomingTitle(x.worker_name)}</div>
            <p className="mt-1 text-sm">{t.incomingLine(x.worker_name, `${t.day(x.my_day)} (${x.my_time})`, `${t.day(x.their_day)} (${x.their_time})`)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <form action={answerIncomingSwap.bind(null, x.id, true)}><button className="min-h-[48px] w-full rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white">{t.accept}</button></form>
              <form action={answerIncomingSwap.bind(null, x.id, false)}><button className="min-h-[48px] w-full rounded-xl border-[1.5px] border-[#0B6B5E] bg-white text-sm font-semibold text-[#0B6B5E]">{t.decline}</button></form>
            </div>
            <p className="mt-2 text-center text-sm font-medium text-[#0A5449]">{t.sayingNo}</p>
          </section>
        ))}

        {/* the five kinds of request */}
        <h2 className="mt-4 text-base font-bold">{t.askWhat}</h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {choices.map((c, i) => (
            <a key={c.key} href={`/requests?form=${c.key}#form`} aria-current={form === c.key ? 'true' : undefined}
              className={`flex min-h-[52px] items-center justify-center rounded-xl px-2 text-center text-sm font-semibold ${i === choices.length - 1 ? 'col-span-2' : ''} ${form === c.key ? 'bg-[#0B6B5E] text-white' : 'border border-[#0B6B5E] bg-white text-[#0B6B5E]'}`}>
              {c.label}
            </a>
          ))}
        </div>

        {form && (
          <section id="form" className={`mt-3 scroll-mt-4 ${box}`}>
            <h2 className="font-bold">{choices.find((c) => c.key === form)!.label}</h2>
            {form === 'holiday' && (
              <>
                <div className="mt-2 rounded-xl bg-[#0B6B5E] px-4 py-3 text-white">
                  <div className="text-[18px] font-bold leading-tight">{t.daysLeft(h.left, h.year)}</div>
                  <div className="text-sm text-[#CDE9E2]">{t.daysOf(h.total, h.used, h.waiting)}</div>
                </div>
                <HolidayForm lang={s.lang} today={today} workDays={h.workDays} free={h.free} left={h.left} action={sendHolidayRequest} />
                <p className="mt-2 text-[11px] text-[#6B7872]">{t.lawHoliday}</p>
              </>
            )}
            {form === 'leave' && (
              <>
                {owed.map((l) => <p key={l.id} className="mt-2 rounded-lg bg-[#FFF8EC] px-3 py-2 text-sm text-[#7A4B00]">{t.stillOwe(t.hours(l.missing_hours ?? 0))}</p>)}
                {canAsk.length
                  ? <LeaveForm action={sendLeaveRequest} breaks={breaks} cancelHref="/requests" lang={s.lang}
                      shifts={canAsk.map((x) => ({ id: x.id, day: x.day, start: hm5(x.start_time), end: hm5(x.end_time), label: `${t.day(x.day)} · ${hm5(x.start_time)}–${hm5(x.end_time)}` }))} />
                  : <p className="mt-2 text-sm text-[#4B5A53]">{t.noComingShifts}</p>}
              </>
            )}
            {form === 'swap' && <SwapForm lang={s.lang} mine={r.myShifts} options={r.options} action={sendSwap} />}
            {form === 'days' && (
              <form action={sendDays} className="mt-3 grid gap-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] p-3">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs font-semibold">{t.daysFrom}<input type="date" name="from" required min={today} className="mt-1 block min-h-[48px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 text-base" /></label>
                  <label className="text-xs font-semibold">{t.daysTo}<input type="date" name="to" required min={today} className="mt-1 block min-h-[48px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 text-base" /></label>
                </div>
                <label className="text-xs font-semibold">{t.daysReason}
                  <input name="reason" maxLength={200} className="mt-1 block min-h-[48px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 text-base" />
                  <span className="mt-0.5 block font-normal text-[#6B7872]">{t.daysReasonHint}</span>
                </label>
                <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-[#C9D3CE] bg-white px-3 text-sm font-semibold">
                  <input type="checkbox" name="extra" className="h-5 w-5 shrink-0 accent-[#0B6B5E]" /> {t.daysExtra}
                </label>
                <button className="min-h-[48px] rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white">{t.daysSend}</button>
              </form>
            )}
            {form === 'data' && <DataForm lang={s.lang} current={r.current} action={sendData} />}
          </section>
        )}

        {/* one list of everything she asked, with the answers */}
        <section id="mine" className={`mt-4 scroll-mt-4 ${box}`}>
          <h2 className="font-bold">{t.myAll}</h2>
          {listed === 0 && <p className="mt-1 text-sm text-[#4B5A53]">{t.noneYet}</p>}
          <ul className="mt-1 divide-y divide-[#EEF1EF] text-sm">
            {h.requests.map((x) => (
              <li key={x.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2"><b>{t.lHoliday(x.paid)} · {range(x.from_day, x.to_day)}</b>
                  {badge(x.status === 'waiting' ? t.sWaiting : x.status === 'approved' ? t.sApproved : t.sRefused, x.status)}</div>
                <div className="text-[#4B5A53]">{t.workingDays(x.days)}{x.file_id && <> · <a href={`/papers/${x.file_id}`} target="_blank" rel="noopener" className="text-[#0B6B5E] underline">{t.writtenRequest}</a></>}</div>
                {x.status === 'refused' && x.comment && <div className="text-[#8F2414]">{t.hReason(x.comment)}</div>}
              </li>
            ))}
            {leaves.slice(0, 8).map((l) => (
              <li key={l.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2"><b>{t.leaveAt(l.mode === 'leave', hm5(l.at_time), t.day(l.day))}</b>
                  {badge(l.status === 'waiting' ? t.sWaiting : l.status === 'approved' ? t.sApproved : t.sRefused, l.status === 'waiting' ? 'waiting' : l.status === 'approved' ? 'approved' : 'refused')}</div>
                {l.status === 'refused' && l.comment && <div className="text-[#8F2414]">{t.hReason(l.comment)}</div>}
                {l.status === 'approved' && <div className="text-[#4B5A53]">{l.takeover === 'none' ? t.yesNobody : l.taker_name ? t.yesTaker(l.taker_name) : t.yesArranging}</div>}
              </li>
            ))}
            {r.swaps.filter((x) => !(x.colleague_id === s.workerId && x.status === 'asked')).map((x) => {
              const mine = x.worker_id === s.workerId;
              const other = mine ? x.colleague_name : x.worker_name;
              const word = x.status === 'asked' ? t.sAsked(other) : x.status === 'declined' ? t.sDeclined(x.colleague_name) : x.status === 'checking' ? t.sChecking
                : x.status === 'waiting' ? t.sWaiting : x.status === 'broken' ? t.sBroken : x.status === 'approved' ? t.sApproved : t.sRefused;
              const kind = x.status === 'approved' ? 'approved' : x.status === 'declined' || x.status === 'broken' || x.status === 'refused' ? 'refused' : 'waiting';
              return (
                <li key={x.id} className="py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2"><b>{mine ? t.lSwap(other) : t.lSwapFrom(other)}</b>{badge(word, kind)}</div>
                  <div className="text-[#4B5A53]">{mine ? t.swapLine(t.day(x.my_day), t.day(x.their_day), x.colleague_name) : t.swapLine(t.day(x.their_day), t.day(x.my_day), x.worker_name)}</div>
                  {x.status === 'broken' && x.problem && <div className="text-[#8F2414]">{x.problem}</div>}
                  {x.status === 'refused' && x.comment && <div className="text-[#8F2414]">{t.hReason(x.comment)}</div>}
                </li>
              );
            })}
            {r.days.map((x) => (
              <li key={x.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2"><b>{t.lDays} · {range(x.from_day, x.to_day)}</b>
                  {badge(x.status === 'waiting' ? t.sWaiting : x.status === 'approved' ? t.sApproved : t.sRefused, x.status)}</div>
                {(x.reason || x.wants_extra) && <div className="text-[#4B5A53]">{[x.reason && `“${x.reason}”`, x.wants_extra && t.wantsExtraNote].filter(Boolean).join(' · ')}</div>}
                {x.status === 'refused' && x.comment && <div className="text-[#8F2414]">{t.hReason(x.comment)}</div>}
              </li>
            ))}
            {r.data.map((x) => (
              <li key={x.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2"><b>{t.lData(x.kind)}</b>
                  {badge(x.status === 'waiting' ? t.sWaiting : x.status === 'approved' ? t.sApproved : t.sRefused, x.status)}</div>
                {(x.new_value || x.note) && <div className="break-words text-[#4B5A53]">{x.new_value ?? `“${x.note}”`}</div>}
                {x.status === 'approved' && x.kind === 'certificate' && x.file_id && <a href={`/papers/${x.file_id}`} target="_blank" rel="noopener" className="text-[#0B6B5E] underline">{t.certificateReady}</a>}
                {x.status === 'refused' && x.comment && <div className="text-[#8F2414]">{t.hReason(x.comment)}</div>}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <WorkerTabs session={s} current="requests" />
    </>
  );
}
