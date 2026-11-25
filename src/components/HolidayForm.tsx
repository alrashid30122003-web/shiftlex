'use client';
// "Holiday" (phone): paid holiday or an unpaid day off, two dates from the phone's own calendar, and one line that
// appears once both dates are picked: "This uses X of your days · Y left after" (paid), or how many working days go
// without pay (unpaid: the holiday days stay). Send is enabled only then. Only her working days count, so the page
// gets the list of her planned days.
import { useState } from 'react';
import { countWorkingDays } from '@/lib/worker';
import { texts, type Lang } from '@/lib/worker-texts';

export function HolidayForm({ lang, today, workDays, free, left, action }: {
  lang: Lang; today: string; workDays: string[];
  free: number;   // paid days she can still ask for (left this year minus paid requests waiting)
  left: number;   // paid days left this year
  action: (form: FormData) => void | Promise<void>;
}) {
  const t = texts(lang);
  const [paid, setPaid] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const chosen = Boolean(from && to && to >= from);
  const uses = countWorkingDays(workDays, from, to);
  const ok = chosen && uses > 0 && (!paid || uses <= free);
  const input = 'mt-1 block min-h-[48px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 text-base';
  const choice = (on: boolean) => `flex min-h-[56px] cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-sm ${on ? 'border-[1.5px] border-[#0B6B5E] bg-white' : 'border-[#C9D3CE] bg-white/60'}`;

  return (
    <form action={action} className="mt-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] p-3">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">{t.kHoliday}</legend>
        <label className={choice(paid)}>
          <input type="radio" name="paid" value="yes" checked={paid} onChange={() => setPaid(true)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0B6B5E]" />
          <span><b>{t.paidHoliday}</b><span className="block text-xs text-[#4B5A53]">{t.paidHint}</span></span>
        </label>
        <label className={choice(!paid)}>
          <input type="radio" name="paid" value="no" checked={!paid} onChange={() => setPaid(false)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0B6B5E]" />
          <span><b>{t.unpaidDayOff}</b><span className="block text-xs text-[#4B5A53]">{t.unpaidHint}</span></span>
        </label>
      </fieldset>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold">{t.firstDay}
          <input type="date" name="from" required min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (to && e.target.value > to) setTo(e.target.value); }} className={input} />
        </label>
        <label className="text-xs font-semibold">{t.lastDay}
          <input type="date" name="to" required min={from || today} value={to} onChange={(e) => setTo(e.target.value)} className={input} />
        </label>
      </div>
      {chosen && (
        <p role="status" className={`mt-3 rounded-lg border bg-white px-3 py-2 text-sm ${ok ? 'border-[#9FD1C5] text-[#0A5449]' : 'border-[#E8B4A8] text-[#8F2414]'}`}>
          {uses === 0 ? t.usesNone
            : paid && uses > free ? t.notEnough(uses, Math.max(free, 0))
            : <b>{paid ? t.usesLine(uses, free - uses) : t.unpaidLine(uses, left)}</b>}
        </p>
      )}
      <button disabled={!ok} className="mt-3 min-h-[48px] w-full rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white disabled:opacity-40">{t.sendHoliday}</button>
    </form>
  );
}
