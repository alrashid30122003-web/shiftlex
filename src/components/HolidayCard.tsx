// The manager's card for one holiday request (inside the "Requests" box of the schedule): what is asked, how many
// days the worker has, who of the same station is free on each working day, and the two answers. Saying no needs a
// reason, because the worker reads it. The words are in the manager's language (src/lib/request-card-texts.ts).
import type { HolidayCard as Card } from '@/lib/holiday';
import { texts as workerTexts } from '@/lib/worker-texts';
import { requestCardTexts } from '@/lib/request-card-texts';
import { answerHoliday } from '@/app/schedule/actions';

export function HolidayRequestCard({ card: c, lang = 'en' }: { card: Card; lang?: string }) {
  const t = requestCardTexts(lang), w8 = workerTexts(lang);
  const clash = c.days_list.filter((d) => d.alsoOnLeave.length > 0);
  return (
    <div className="mt-2 rounded-lg border border-[#C4D4F2] bg-white p-3">
      <div>
        <b>{c.worker_name}</b> <span className="font-mono text-xs text-[#4B5A53]">{c.code}</span> {t.asksFor} <b>{t.holiday(c.paid)}</b>: {w8.dateOnly(c.from_day)} – {w8.dateOnly(c.to_day)} ·{' '}
        <b>{t.workingDays(c.days)}</b>{c.paid ? t.paidLeft(c.left, c.left - c.days) : t.unpaidLeft(c.left)}
        {c.file_id && <> · <a href={`/papers/${c.file_id}`} target="_blank" rel="noopener" className="font-semibold text-[#0B6B5E] hover:underline">{t.writtenPdf}</a></>}
      </div>
      <ul className="mt-1.5 grid gap-0.5 text-[13px] text-[#4B5A53]">
        {c.days_list.map((d) => (
          <li key={d.day}>
            <b className="text-[#15201B]">{w8.dateOnly(d.day)}</b>{c.station ? ` · ${c.station}` : ''}: {d.free.length ? t.freeThatDay(d.free.join(', ')) : <span className="font-semibold text-[#7A4B00]">{t.nobodyFree}</span>}
          </li>
        ))}
      </ul>
      {clash.length > 0 && (
        <p className="mt-1.5 rounded-md bg-[#FDF3F0] px-2 py-1 text-[13px] font-semibold text-[#8F2414]">
          {t.clash(clash.map((d) => t.clashPart(d.alsoOnLeave.join(t.and), d.alsoOnLeave.length > 1, w8.dateOnly(d.day))).join('; '))}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button formAction={answerHoliday.bind(null, c.id, true)} className="rounded-md bg-[#1F4489] px-3 py-1.5 text-xs font-semibold text-white">{t.approve}</button>
        <input name={`holiday_reason_${c.id}`} placeholder={t.reasonPh} aria-label={t.reasonAria}
          className="min-w-[220px] flex-1 rounded-md border border-[#C9D3CE] bg-white px-2 py-1.5 text-xs" />
        <button formAction={answerHoliday.bind(null, c.id, false)} className="rounded-md border border-[#1F4489] px-3 py-1.5 text-xs font-semibold text-[#1F4489]">{t.sayNo}</button>
      </div>
    </div>
  );
}
