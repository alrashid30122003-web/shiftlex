// The manager's card for one holiday request (inside the "Requests" box of the schedule): what is asked, how many
// days the worker has, who of the same station is free on each working day, and the two answers. Saying no needs a
// reason, because the worker reads it.
import type { HolidayCard as Card } from '@/lib/holiday';
import { dayMonth } from '@/lib/dates';
import { answerHoliday } from '@/app/schedule/actions';

export function HolidayRequestCard({ card: c }: { card: Card }) {
  const clash = c.days_list.filter((d) => d.alsoOnLeave.length > 0);
  return (
    <div className="mt-2 rounded-lg border border-[#C4D4F2] bg-white p-3">
      <div>
        <b>{c.worker_name}</b> <span className="font-mono text-xs text-[#4B5A53]">{c.code}</span> asks for <b>{c.paid ? 'holiday' : 'unpaid days off'}</b>: {dayMonth(c.from_day)} – {dayMonth(c.to_day)} ·{' '}
        <b>{c.days} working day{c.days === 1 ? '' : 's'}</b>{c.paid ? <> · has {c.left} day{c.left === 1 ? '' : 's'} left this year ({c.left - c.days} after this)</> : <> without pay · the holiday days stay {c.left}</>}
        {c.file_id && <> · <a href={`/papers/${c.file_id}`} target="_blank" rel="noopener" className="font-semibold text-[#0B6B5E] hover:underline">the written request (PDF)</a></>}
      </div>
      <ul className="mt-1.5 grid gap-0.5 text-[13px] text-[#4B5A53]">
        {c.days_list.map((d) => (
          <li key={d.day}>
            <b className="text-[#15201B]">{dayMonth(d.day)}</b>{c.station ? ` · ${c.station}` : ''}: {d.free.length ? <>free that day and can cover: {d.free.join(', ')}</> : <span className="font-semibold text-[#7A4B00]">nobody of this station is free that day</span>}
          </li>
        ))}
      </ul>
      {clash.length > 0 && (
        <p className="mt-1.5 rounded-md bg-[#FDF3F0] px-2 py-1 text-[13px] font-semibold text-[#8F2414]">
          Careful: {clash.map((d) => `${d.alsoOnLeave.join(' and ')} (same station) ${d.alsoOnLeave.length > 1 ? 'are' : 'is'} already on leave on ${dayMonth(d.day)}`).join('; ')}. If you approve, nobody of this station is left on those days.
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button formAction={answerHoliday.bind(null, c.id, true)} className="rounded-md bg-[#1F4489] px-3 py-1.5 text-xs font-semibold text-white">Approve</button>
        <input name={`holiday_reason_${c.id}`} placeholder="Reason, if you say no (the worker reads it)" aria-label="Reason, if you say no"
          className="min-w-[220px] flex-1 rounded-md border border-[#C9D3CE] bg-white px-2 py-1.5 text-xs" />
        <button formAction={answerHoliday.bind(null, c.id, false)} className="rounded-md border border-[#1F4489] px-3 py-1.5 text-xs font-semibold text-[#1F4489]">Say no</button>
      </div>
    </div>
  );
}
