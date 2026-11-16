// One "leave early / come late" request in the manager's Requests panel: what the worker asks, what they chose for
// the missing hours, who can take the remaining hours — and three answers. Plain words only; the grey line under it
// says why this person is suggested. (Lives inside the panel's <form>, so the buttons are form buttons.)
import { dayMonth } from '@/lib/dates';
import { choiceText, firstName, type LeaveCard } from '@/lib/leave';
import { whyTaker } from '@/lib/rules/messages';
import { answerLeave, sayNoLeave } from '@/app/schedule/actions';

export function LeaveRequestCard({ card, changeHref }: { card: LeaveCard; changeHref: (workerId: string) => string }) {
  const { request: r, split, chosen, others, rate } = card;
  const at = r.at_time.slice(0, 5), rest = `${split.rest.start}–${split.rest.end}`;
  const payWord = rate >= 2 ? 'double pay' : 'normal pay';
  return (
    <div className="mt-2 rounded-lg border border-[#C4D4F2] bg-white px-4 py-3">
      <p>
        <b>{r.worker_name}</b> {r.mode === 'leave' ? `wants to leave at ${at}` : `can only start at ${at}`} on {dayMonth(r.day)}. They chose: {choiceText(r.missing, split.missing)}.{' '}
        {card.stale ? 'The shift has changed since they asked, so the only answer left is no.'
          : chosen ? `${firstName(chosen.full_name)} can take ${rest} (${rate >= 2 ? 'their rest day, so double pay' : 'planned in time, so normal pay'}).`
          : `Nobody is free to take ${rest}.`}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {chosen && <button formAction={answerLeave.bind(null, r.id, chosen.id)} formNoValidate className="rounded-md bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white">Approve — {firstName(chosen.full_name)} takes over</button>}
        {!card.stale && (
          <button formAction={answerLeave.bind(null, r.id, null)} formNoValidate disabled={!card.canRunShort}
            title={card.canRunShort ? 'Somebody else is at this station for those hours' : 'Nobody else is at this station for those hours, so someone has to take over'}
            className="rounded-md border border-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-[#0B6B5E] disabled:cursor-not-allowed disabled:border-[#C9D3CE] disabled:text-[#9AA8A1]">Approve — nobody takes over</button>
        )}
        <span className="flex items-center gap-1.5">
          <input name={`comment_${r.id}`} maxLength={200} placeholder="Short comment for a no" aria-label={`Comment for ${r.worker_name}`} className="w-52 rounded-md border border-[#C9D3CE] px-2 py-1 text-xs" />
          <button formAction={sayNoLeave.bind(null, r.id)} formNoValidate className="rounded-md border border-[#C2412C] px-3 py-1.5 text-xs font-semibold text-[#8F2414]">Say no</button>
        </span>
      </div>
      {chosen && (
        <p className="mt-2 text-xs text-[#6B7872]">
          Why {firstName(chosen.full_name)}? {whyTaker(chosen, card.station.toLowerCase(), split.rest.start, split.rest.end)}{' '}
          {others.length > 0
            ? <>Others: {others.map((o) => `${firstName(o.full_name)} (${o.reserve ? 'reserve, ' : ''}${payWord})`).join(', ')} — <a href={changeHref(others[0].id)} className="font-semibold underline">change</a></>
            : 'Nobody else is free for those hours.'}
        </p>
      )}
    </div>
  );
}
