export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { LangSwitch } from '@/components/LangSwitch';
import { HolidayForm } from '@/components/HolidayForm';
import { getClock } from '@/lib/clock';
import { loadMyHoliday } from '@/lib/holiday';
import { texts } from '@/lib/worker-texts';
import { plain } from '@/lib/words';
import { sendHolidayRequest } from '@/app/me/actions';

// "Holiday" (phone): first the number she wants to know (days left this year), then the two dates, then her requests.
export default async function Holiday({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const { msg } = await searchParams;
  const { today, h } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    return { today, h: await loadMyHoliday(q, s.workerId!, today) };
  });
  const span = (a: string, b: string) => (a === b ? `${t.dateOnly(a)} ${a.slice(0, 4)}` : `${t.dateOnly(a)} – ${t.dateOnly(b)} ${b.slice(0, 4)}`);
  const badge = { waiting: 'bg-[#FFF1D6] text-[#7A4B00]', approved: 'bg-[#D7EEDF] text-[#1D6B3E]', refused: 'bg-[#FDECE8] text-[#8F2414]' };
  const word = { waiting: t.hWaiting, approved: t.hApproved, refused: t.hRefused };

  return (
    <>
      <Header session={s} current="/me" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <LangSwitch lang={s.lang} back="/holiday" label={t.languageLabel} />
        <a href="/me" className="inline-flex min-h-[40px] items-center text-sm font-semibold text-[#0B6B5E]">{t.back}</a>
        <h1 className="mb-3 text-2xl font-bold">{t.holidayTitle}</h1>
        {msg && <p role="status" className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(msg)}</p>}

        <section className="rounded-2xl bg-[#0B6B5E] px-5 py-4 text-white">
          <div className="text-[24px] font-bold leading-tight">{t.daysLeft(h.left, h.year)}</div>
          <div className="mt-1 text-sm text-[#CDE9E2]">{t.daysOf(h.total, h.used, h.waiting)}</div>
        </section>

        <section className="mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <h2 className="font-bold">{t.askHoliday}</h2>
          <HolidayForm lang={s.lang} today={today} workDays={h.workDays} free={h.free} action={sendHolidayRequest} />
          <p className="mt-2 text-[11px] text-[#6B7872]">{t.lawHoliday}</p>
        </section>

        <section className="mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <h2 className="font-bold">{t.myRequests}</h2>
          {h.requests.length === 0 && <p className="mt-1 text-sm text-[#4B5A53]">{t.noHolidayYet}</p>}
          <ul className="mt-1 divide-y divide-[#EEF1EF] text-sm">
            {h.requests.map((r) => (
              <li key={r.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{span(r.from_day, r.to_day)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${badge[r.status]}`}>{word[r.status]}</span>
                </div>
                <div className="text-[#4B5A53]">{t.workingDays(r.days)}{r.file_id && <> · <a href={`/papers/${r.file_id}`} target="_blank" rel="noopener" className="text-[#0B6B5E] underline">{t.writtenRequest}</a></>}</div>
                {r.status === 'refused' && r.comment && <div className="text-[#8F2414]">{t.hReason(r.comment)}</div>}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
