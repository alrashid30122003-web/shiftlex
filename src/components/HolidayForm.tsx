'use client';
// "Ask for holiday" (phone): two dates from the phone's own calendar, and one line that changes while she chooses:
// how many of her days this uses. Only her working days count, so the page gets the list of her planned days.
import { useState } from 'react';
import { countWorkingDays } from '@/lib/worker';
import { texts, type Lang } from '@/lib/worker-texts';

export function HolidayForm({ lang, today, workDays, free, action }: {
  lang: Lang; today: string; workDays: string[]; free: number; action: (form: FormData) => void | Promise<void>;
}) {
  const t = texts(lang);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const chosen = Boolean(from && to && to >= from);
  const uses = countWorkingDays(workDays, from, to);
  const ok = chosen && uses > 0 && uses <= free;
  const input = 'mt-1 block min-h-[48px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 text-base';

  return (
    <form action={action} className="mt-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold">{t.firstDay}
          <input type="date" name="from" required min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (to && e.target.value > to) setTo(e.target.value); }} className={input} />
        </label>
        <label className="text-xs font-semibold">{t.lastDay}
          <input type="date" name="to" required min={from || today} value={to} onChange={(e) => setTo(e.target.value)} className={input} />
        </label>
      </div>
      {chosen && (
        <p role="status" className={`mt-3 rounded-lg border bg-white px-3 py-2 text-sm ${ok ? 'border-[#9FD1C5] text-[#0A5449]' : 'border-[#E8B4A8] text-[#8F2414]'}`}>
          {uses === 0 ? t.usesNone : uses > free ? t.notEnough(uses, Math.max(free, 0)) : <><b>{t.thisUses(uses)}</b> {t.afterThat(free - uses)}</>}
        </p>
      )}
      <button disabled={!ok} className="mt-3 min-h-[48px] w-full rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white disabled:opacity-40">{t.sendHoliday}</button>
    </form>
  );
}
