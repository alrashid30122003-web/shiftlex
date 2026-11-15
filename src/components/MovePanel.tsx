// One shift, by hand: change its times, remove it, make it a leave day, mark it sick — or move it to someone else:
// every possible worker with the result of the rules engine before anything is saved.
// Green = lawful. Red = which rule it breaks (in plain words), and, if there is one, a swap that makes it lawful.
// If the shift itself is red, the panel starts with why, and what to do about it.
import { addDays, dayLabel, hm } from '@/lib/dates';
import { checkChange, suggestSwap, tryMove, type Violation, type WorkShift } from '@/lib/rules/rules';
import { W } from '@/lib/words';
import { changeShift, markSick, moveShift, swapShifts } from '@/app/schedule/actions';
import { RuleCards, RuleLine } from './RuleCard';
import type { Shift, Worker } from './ScheduleGrid';

export function MovePanel({ shift, workers, checkShifts, problems = [], letter, monday, published, today }: {
  shift: Shift; workers: Worker[]; checkShifts: WorkShift[]; problems?: Violation[]; letter: string; monday: string; published: boolean; today: string;
}) {
  const name = (id: string | null) => workers.find((w) => w.id === id)?.full_name ?? '?';
  const candidates = workers
    .filter((w) => w.id !== shift.worker_id)
    .map((w) => {
      // sick or on leave that day or the day before: not offered at all (not a rule of the Code, just common sense)
      const away = checkShifts.some((x) => x.worker_id === w.id && (x.kind === 'sick' || x.kind === 'leave') && (x.day === shift.day || x.day === addDays(shift.day, -1)));
      const wrong = away ? [] : tryMove(checkShifts, shift.id, w.id, { from: shift.day, to: shift.day });
      const swap = wrong.length ? suggestSwap(checkShifts, shift.id, w.id, today) : null;
      return { w, away, wrong, swap };
    })
    // same station first, then lawful ones, then by name
    .sort((a, b) => Number(b.w.station_id === shift.station_id) - Number(a.w.station_id === shift.station_id)
      || Number(a.away) - Number(b.away) || a.wrong.length - b.wrong.length || a.w.full_name.localeCompare(b.w.full_name));
  const notice = checkChange(today, shift.day, 'reason given', published).filter((v) => v.level === 'warning');
  const reasonField = published && (
    <div className="mt-3">
      <label htmlFor="reason" className="mb-1 block text-xs font-semibold">Reason (this week was already {W.sent}, so the law asks for one)</label>
      <input id="reason" name="reason" required className="w-full rounded-lg border border-[#C9D3CE] px-3 py-2 text-sm" placeholder="e.g. Laima asked for an extra shift" />
      {notice.length > 0 && <RuleCards violations={notice} className="mt-2 grid gap-2" />}
    </div>
  );

  // A leave day: the only change is taking the leave away (the day becomes a day off; a shift can then be added).
  if (shift.kind === 'leave') return (
    <form className="mb-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4">
      <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
      <input type="hidden" name="shift" value={shift.id} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-[#0B6B5E]">Leave day</div>
          <div className="text-lg font-bold">{shift.worker} · {dayLabel(shift.day)} · on leave</div>
        </div>
        <a href={`/schedule?branch=${letter}&week=${monday}`} className="text-sm font-semibold text-[#4B5A53] hover:underline">Cancel</a>
      </div>
      {reasonField}
      <button formAction={changeShift.bind(null, 'remove')} className="mt-3 rounded-lg border border-[#C2412C] bg-white px-3 py-1.5 text-xs font-semibold text-[#8F2414]">Take the leave away (back to a day off)</button>
    </form>
  );

  return (
    <form className="mb-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4">
      <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
      <input type="hidden" name="shift" value={shift.id} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-[#0B6B5E]">Change a shift</div>
          <div className="text-lg font-bold">{shift.worker} · {dayLabel(shift.day)} · {hm(shift.start_time)}–{hm(shift.end_time)} <span className="font-mono text-sm font-medium text-[#4B5A53]">{shift.zone}</span></div>
          <div className="text-xs text-[#4B5A53]">Every change is checked against the law before it is saved.</div>
        </div>
        <span className="flex items-center gap-3">
          <button formAction={markSick} formNoValidate className="rounded-lg border border-[#C2412C] px-3 py-1.5 text-xs font-semibold text-[#8F2414]">Mark sick (worker called in)</button>
          <a href={`/schedule?branch=${letter}&week=${monday}`} className="text-sm font-semibold text-[#4B5A53] hover:underline">Cancel</a>
        </span>
      </div>
      {problems.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-xs font-semibold text-[#8F2414]">Why this shift is red</div>
          <RuleCards violations={problems} name={(id) => name(id)} className="grid gap-2" />
        </div>
      )}
      {reasonField}
      <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg bg-[#F3F5F4] px-3 py-2 text-sm">
        <label className="text-xs font-semibold">Start<input name="start" type="time" defaultValue={hm(shift.start_time)} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1 text-sm font-normal" /></label>
        <label className="text-xs font-semibold">End<input name="end" type="time" defaultValue={hm(shift.end_time)} className="mt-0.5 block rounded-md border border-[#C9D3CE] px-2 py-1 text-sm font-normal" /></label>
        <button formAction={changeShift.bind(null, 'times')} className="rounded-lg bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white">Save new times</button>
        <button formAction={changeShift.bind(null, 'leave')} className="rounded-lg border border-[#C9D3CE] bg-white px-3 py-1.5 text-xs font-semibold">Make it a leave day</button>
        <button formAction={changeShift.bind(null, 'remove')} className="rounded-lg border border-[#C2412C] bg-white px-3 py-1.5 text-xs font-semibold text-[#8F2414]">Remove this shift</button>
      </div>
      <div className="mt-3 text-xs font-semibold text-[#0B6B5E]">Or move it to someone else</div>
      <ul className="mt-1 divide-y divide-[#EEF1EF] text-sm">
        {candidates.map(({ w, away, wrong, swap }) => (
          <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="w-44 font-semibold">{w.full_name} <span className="font-mono text-xs font-medium text-[#4B5A53]">{w.code}</span></span>
            {away ? <span className="text-xs text-[#6B7872]">sick or on leave around this day — not offered</span> : wrong.length === 0
              ? <span className="rounded-full bg-[#D7EEDF] px-2 py-px text-[11px] font-bold text-[#1D6B3E]">OK · {W.allRulesOk}</span>
              : <span className="flex max-w-[640px] flex-col gap-0.5">{wrong.map((v, i) => <RuleLine key={i} v={v} />)}</span>}
            <span className="ml-auto flex gap-2">
              {!away && wrong.length === 0 && (
                <button formAction={moveShift.bind(null, w.id)} className="rounded-lg bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white">Move to {w.full_name}</button>
              )}
              {swap && (
                <button formAction={swapShifts.bind(null, w.id, swap.id)} className="rounded-lg border border-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-[#0B6B5E]">
                  Swap: {name(shift.worker_id)} works {w.full_name}’s {dayLabel(swap.day)}
                </button>
              )}
            </span>
          </li>
        ))}
        {candidates.length === 0 && <li className="py-2 text-[#4B5A53]">There is nobody else to move it to yet. Add more workers on the Staff page.</li>}
      </ul>
    </form>
  );
}
