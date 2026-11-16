'use client';
// The worker's form "Leave early or come late" (phone). The summary under the choices changes as they choose, so they
// read what will happen before they send. The words and the arithmetic come from src/lib/leave.ts.
import { useState } from 'react';
import { MISSING_CHOICES, workerSummary, type Missing } from '@/lib/leave';
import type { BreakRule } from '@/lib/rotation';

type MyShift = { id: string; day: string; start: string; end: string; label: string };

export function LeaveForm({ shifts, breaks, action, cancelHref }: {
  shifts: MyShift[]; breaks: BreakRule; action: (form: FormData) => void | Promise<void>; cancelHref: string;
}) {
  const [shiftId, setShiftId] = useState(shifts[0].id);
  const [mode, setMode] = useState<'leave' | 'late'>('leave');
  const [time, setTime] = useState('');
  const [missing, setMissing] = useState<Missing>('unpaid');
  const shift = shifts.find((x) => x.id === shiftId) ?? shifts[0];
  const inside = /^\d{2}:\d{2}$/.test(time) && time > shift.start && time < shift.end;
  const radio = 'mt-0.5 h-4 w-4 shrink-0 accent-[#0B6B5E]';

  return (
    <form action={action} className="mt-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] p-3 text-sm">
      <div className="font-bold">Leave early or come late</div>

      <label htmlFor="leave-shift" className="mb-1 mt-3 block text-xs font-semibold">Which shift?</label>
      <select id="leave-shift" name="shift" value={shiftId} onChange={(e) => setShiftId(e.target.value)} className="w-full rounded-lg border border-[#C9D3CE] bg-white px-3 py-2">
        {shifts.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>

      <div className="mt-3 grid gap-1.5">
        <label className="flex items-start gap-2"><input type="radio" name="mode" value="leave" checked={mode === 'leave'} onChange={() => setMode('leave')} className={radio} /> I need to leave at</label>
        <label className="flex items-start gap-2"><input type="radio" name="mode" value="late" checked={mode === 'late'} onChange={() => setMode('late')} className={radio} /> I can only start at</label>
      </div>
      <input type="time" name="time" required value={time} onChange={(e) => setTime(e.target.value)} min={shift.start} max={shift.end}
        aria-label={mode === 'leave' ? 'I need to leave at' : 'I can only start at'} className="mt-1.5 w-full rounded-lg border border-[#C9D3CE] bg-white px-3 py-2" />
      {time && !inside && <p className="mt-1 text-xs text-[#8F2414]">Choose a time inside your shift, between {shift.start} and {shift.end}.</p>}

      <fieldset className="mt-3">
        <legend className="mb-1 text-xs font-semibold">What happens to the missing hours?</legend>
        <div className="grid gap-1.5">
          {MISSING_CHOICES.map((c) => (
            <label key={c.value} className="flex items-start gap-2"><input type="radio" name="missing" value={c.value} checked={missing === c.value} onChange={() => setMissing(c.value)} className={radio} /> {c.label}</label>
          ))}
        </div>
      </fieldset>

      {inside && (
        <p role="status" className="mt-3 rounded-lg border border-[#9FD1C5] bg-white px-3 py-2 text-[#0A5449]">
          {workerSummary({ mode, at_time: time, old_start: shift.start, old_end: shift.end, day: shift.day }, breaks)}
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button disabled={!inside} className="rounded-xl bg-[#0B6B5E] py-3 text-sm font-semibold text-white disabled:opacity-40">Send request</button>
        <a href={cancelHref} className="rounded-xl border border-[#C9D3CE] bg-white py-3 text-center text-sm font-semibold">Cancel</a>
      </div>
    </form>
  );
}
