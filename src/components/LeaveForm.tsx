'use client';
// The worker's form "Leave early or come late" (phone). The summary under the choices changes as they choose, so they
// read what will happen before they send. The arithmetic comes from src/lib/leave.ts, the words from
// src/lib/worker-texts.ts in the worker's language.
import { useState } from 'react';
import { MISSING_CHOICES, workerSummary, type Missing } from '@/lib/leave';
import type { BreakRule } from '@/lib/rotation';
import { texts, type Lang } from '@/lib/worker-texts';

type MyShift = { id: string; day: string; start: string; end: string; label: string };

export function LeaveForm({ shifts, breaks, action, cancelHref, lang = 'en' }: {
  shifts: MyShift[]; breaks: BreakRule; action: (form: FormData) => void | Promise<void>; cancelHref: string; lang?: Lang;
}) {
  const t = texts(lang);
  const [shiftId, setShiftId] = useState(shifts[0].id);
  const [mode, setMode] = useState<'leave' | 'late'>('leave');
  const [time, setTime] = useState('');
  const [missing, setMissing] = useState<Missing>('unpaid');
  const shift = shifts.find((x) => x.id === shiftId) ?? shifts[0];
  const inside = /^\d{2}:\d{2}$/.test(time) && time > shift.start && time < shift.end;
  const radio = 'mt-0.5 h-5 w-5 shrink-0 accent-[#0B6B5E]';

  return (
    <form action={action} className="mt-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] p-3 text-sm">
      <div className="font-bold">{t.leaveEarlyBtn}</div>

      <label htmlFor="leave-shift" className="mb-1 mt-3 block text-xs font-semibold">{t.lfWhich}</label>
      <select id="leave-shift" name="shift" value={shiftId} onChange={(e) => setShiftId(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 py-2">
        {shifts.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>

      <div className="mt-3 grid gap-2">
        <label className="flex items-start gap-2"><input type="radio" name="mode" value="leave" checked={mode === 'leave'} onChange={() => setMode('leave')} className={radio} /> {t.lfLeave}</label>
        <label className="flex items-start gap-2"><input type="radio" name="mode" value="late" checked={mode === 'late'} onChange={() => setMode('late')} className={radio} /> {t.lfLate}</label>
      </div>
      <input type="time" name="time" required value={time} onChange={(e) => setTime(e.target.value)} min={shift.start} max={shift.end}
        aria-label={mode === 'leave' ? t.lfLeave : t.lfLate} className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 py-2" />
      {time && !inside && <p className="mt-1 text-xs text-[#8F2414]">{t.lfInside(shift.start, shift.end)}</p>}

      <fieldset className="mt-3">
        <legend className="mb-1 text-xs font-semibold">{t.lfMissing}</legend>
        <div className="grid gap-2">
          {MISSING_CHOICES.map((c) => (
            <label key={c.value} className="flex items-start gap-2"><input type="radio" name="missing" value={c.value} checked={missing === c.value} onChange={() => setMissing(c.value)} className={radio} /> {t.lfChoices[c.value]}</label>
          ))}
        </div>
      </fieldset>

      {inside && (
        <p role="status" className="mt-3 rounded-lg border border-[#9FD1C5] bg-white px-3 py-2 text-[#0A5449]">
          {t.lfSummary ? t.lfSummary(mode === 'leave', time, shift.start, shift.end)
            : workerSummary({ mode, at_time: time, old_start: shift.start, old_end: shift.end, day: shift.day }, breaks)}
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button disabled={!inside} className="min-h-[48px] rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white disabled:opacity-40">{t.lfSend}</button>
        <a href={cancelHref} className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#C9D3CE] bg-white text-sm font-semibold">{t.cancel}</a>
      </div>
    </form>
  );
}
