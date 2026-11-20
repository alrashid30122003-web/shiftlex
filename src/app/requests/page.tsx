export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import type { Shift } from '@/components/ScheduleGrid';
import { Header } from '@/components/Header';
import { LangSwitch } from '@/components/LangSwitch';
import { WorkerTabs } from '@/components/WorkerTabs';
import { HolidayForm } from '@/components/HolidayForm';
import { LeaveForm } from '@/components/LeaveForm';
import { getClock } from '@/lib/clock';
import { loadMyHoliday } from '@/lib/holiday';
import { LEAVE_COLUMNS, type LeaveRow } from '@/lib/leave';
import { texts } from '@/lib/worker-texts';
import { plain } from '@/lib/words';
import { sendHolidayRequest, sendLeaveRequest } from '@/app/me/actions';

// The worker's "Requests" tab (phone): everything she asks her manager for, with the answers.
// 1. Holiday: first the number she wants to know (days left this year), then two dates, then her requests.
// 2. Leave early or come late one day (the form opens with ?form=leave).
export default async function Requests({ searchParams }: { searchParams: Promise<{ msg?: string; form?: string }> }) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const { msg, form } = await searchParams;
  const { today, h, coming, requests, breaks } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    return {
      today,
      h: await loadMyHoliday(q, s.workerId!, today),
      // my coming ordinary shifts (what can be shortened), my requests to leave early / come late, the branch's breaks
      coming: await q<Shift>("select * from v_shifts where worker_id = $1 and kind = 'planned' and day >= $2 and end_time > start_time order by day limit 30", [s.workerId, today]),
      requests: await q<LeaveRow>(`select ${LEAVE_COLUMNS} from leave_requests where worker_id = $1 and day >= $2::date - 31 order by day desc`, [s.workerId, today]),
      breaks: (await q('select b.break_rule from branches b join workers w on w.branch_id = b.id where w.id = $1', [s.workerId]))[0]?.break_rule ?? null,
    };
  });
  const hm5 = (x: string) => x.slice(0, 5);
  const asked = (shiftId: string) => requests.find((r) => r.shift_id === shiftId && r.status !== 'refused');
  const canAsk = coming.filter((x) => !asked(x.id));
  const owed = requests.filter((r) => r.status === 'approved' && r.missing === 'makeup' && !r.makeup_shift_id);
  const badge = { waiting: 'bg-[#FFF1D6] text-[#7A4B00]', approved: 'bg-[#D7EEDF] text-[#1D6B3E]', refused: 'bg-[#FDECE8] text-[#8F2414]' };
  const word = { waiting: t.hWaiting, approved: t.hApproved, refused: t.hRefused };
  const box = 'mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5';

  return (
    <>
      <Header session={s} current="/requests" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <LangSwitch lang={s.lang} back="/requests" label={t.languageLabel} />
        <h1 className="text-2xl font-bold">{t.requests}</h1>
        <p className="mb-3 text-sm text-[#4B5A53]">{t.requestsHint}</p>
        {msg && <p role="status" className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(msg)}</p>}

        {/* ---------- holiday ---------- */}
        <section id="holiday" className="scroll-mt-4">
          <div className="rounded-2xl bg-[#0B6B5E] px-5 py-4 text-white">
            <div className="text-[13px] font-semibold text-[#CDE9E2]">{t.holidayTitle}</div>
            <div className="text-[22px] font-bold leading-tight">{t.daysLeft(h.left, h.year)}</div>
            <div className="mt-1 text-sm text-[#CDE9E2]">{t.daysOf(h.total, h.used, h.waiting)}</div>
          </div>
          <div className={box}>
            <h2 className="font-bold">{t.askHoliday}</h2>
            <HolidayForm lang={s.lang} today={today} workDays={h.workDays} free={h.free} action={sendHolidayRequest} />
            <p className="mt-2 text-[11px] text-[#6B7872]">{t.lawHoliday}</p>
            {h.requests.length > 0 && (
              <>
                <h3 className="mt-4 text-sm font-bold">{t.myRequests}</h3>
                <ul className="mt-1 divide-y divide-[#EEF1EF] text-sm">
                  {h.requests.map((r) => (
                    <li key={r.id} className="py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">{t.range(r.from_day, r.to_day)}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${badge[r.status]}`}>{word[r.status]}</span>
                      </div>
                      <div className="text-[#4B5A53]">{t.workingDays(r.days)}{r.file_id && <> · <a href={`/papers/${r.file_id}`} target="_blank" rel="noopener" className="text-[#0B6B5E] underline">{t.writtenRequest}</a></>}</div>
                      {r.status === 'refused' && r.comment && <div className="text-[#8F2414]">{t.hReason(r.comment)}</div>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        {/* ---------- leave early or come late ---------- */}
        <section id="leave" className={`${box} scroll-mt-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">{t.leaveEarlyBtn}</h2>
            {form !== 'leave' && canAsk.length > 0 && <a href="/requests?form=leave#leave" className="inline-flex min-h-[44px] items-center rounded-lg border border-[#0B6B5E] px-3 text-sm font-semibold text-[#0B6B5E]">{t.askBtn}</a>}
          </div>
          {owed.map((r) => <p key={r.id} className="mt-2 rounded-lg bg-[#FFF8EC] px-3 py-2 text-sm text-[#7A4B00]">{t.stillOwe(t.hours(r.missing_hours ?? 0))}</p>)}
          {form === 'leave' && (canAsk.length
            ? <LeaveForm action={sendLeaveRequest} breaks={breaks} cancelHref="/requests#leave" lang={s.lang}
                shifts={canAsk.map((x) => ({ id: x.id, day: x.day, start: hm5(x.start_time), end: hm5(x.end_time), label: `${t.day(x.day)} · ${hm5(x.start_time)}–${hm5(x.end_time)}` }))} />
            : <p className="mt-2 text-sm text-[#4B5A53]">{t.noComingShifts}</p>)}
          {requests.length === 0 && form !== 'leave' && <p className="mt-2 text-sm text-[#4B5A53]">{canAsk.length ? t.noRequests : t.noComingShifts}</p>}
          <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
            {requests.slice(0, 8).map((r) => (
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
      </main>
      <WorkerTabs session={s} current="requests" />
    </>
  );
}
