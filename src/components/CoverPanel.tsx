// "Find cover" for an open shift: who is sick, the ranked candidates with their Labour Code check,
// the current offer and the timeline of everything that happened (by people and automatically).
import { dayLabel, hm } from '@/lib/dates';
import type { Candidate } from '@/lib/cover';
import type { Row } from '@/lib/db';
import { offerCover } from '@/app/schedule/actions';

const time = (t: Date) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
const asked: Record<string, string> = {
  pending: 'offer waiting', awaiting_approval: 'waiting for approval', accepted: 'accepted', declined: 'declined', expired: 'no answer', refused: 'lending refused',
};

export function CoverPanel({ cover, candidates, offers, events, deadline, letter, monday }: {
  cover: Row; candidates: Candidate[]; offers: Row[]; events: Row[]; deadline: Row | undefined; letter: string; monday: string;
}) {
  const active = offers.find((o) => o.status === 'pending' || o.status === 'awaiting_approval');
  const done = cover.status === 'covered';
  return (
    <div className="mb-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-[#0B6B5E]">{done ? 'Covered' : 'Find cover'} · cover is always an offer, never an order</div>
          <div className="text-lg font-bold">{cover.station} <span className="font-mono text-sm font-medium text-[#4B5A53]">{cover.zone}</span> · {dayLabel(cover.day)} · {hm(cover.start_time)}–{hm(cover.end_time)}</div>
          {deadline && <div className="text-xs text-[#7A4B00]">Sodra NP-SD2 due {dayLabel(deadline.due)} · {deadline.about}</div>}
        </div>
        <a href={`/schedule?branch=${letter}&week=${monday}`} className="text-sm font-semibold text-[#4B5A53] hover:underline">Close</a>
      </div>

      {active && <p className="mt-3 rounded-lg bg-[#E2F2EE] px-3 py-2 text-sm text-[#0A5449]">
        {active.status === 'pending'
          ? <>Waiting for <b>{active.full_name}</b> to answer · expires {time(active.expires_at)}. If there is no answer, the next candidate is asked automatically.</>
          : <>Waiting for Manager {active.branch} to approve lending <b>{active.full_name}</b>.</>}
      </p>}

      {!done && (
        <form>
          <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
          <ul className="mt-3 divide-y divide-[#EEF1EF] text-sm">
            {candidates.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-6 font-mono text-xs text-[#4B5A53]">{i + 1}.</span>
                <span className="w-44 font-semibold">{c.full_name} <span className="font-mono text-xs font-medium text-[#4B5A53]">{c.code}</span></span>
                <span className="w-64 text-xs text-[#4B5A53]">{c.tier} · {c.tierLabel} · {c.hours} h this fortnight</span>
                {c.away ? <span className="text-xs text-[#6B7872]">sick or on leave — not offered</span>
                  : c.problems.length === 0 ? <span className="rounded-full bg-[#D7EEDF] px-2 py-px text-[11px] font-bold text-[#1D6B3E]">OK · all rules pass</span>
                  : <span className="flex flex-col">{c.problems.map((v, j) => <span key={j} className="text-xs font-semibold text-[#8F2414]"><span className="mr-1 rounded-full bg-[#FDECE8] px-2 py-px font-bold">{v.rule}</span>{v.message}</span>)}</span>}
                <span className="ml-auto">
                  {c.asked ? <span className="text-xs font-semibold text-[#4B5A53]">{asked[c.asked]}</span>
                    : !c.away && c.problems.length === 0 && !active && (
                      <button formAction={offerCover.bind(null, cover.id, c.id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${c.tier === 3 ? 'border border-[#0B6B5E] text-[#0B6B5E]' : 'bg-[#0B6B5E] text-white'}`}>
                        {c.tier === 3 ? `Ask Manager ${c.branch} to lend` : `Offer to ${c.full_name}`}
                      </button>
                    )}
                </span>
              </li>
            ))}
            {candidates.length === 0 && <li className="py-2 text-[#4B5A53]">Nobody works this station or is trained for it.</li>}
          </ul>
        </form>
      )}

      <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-[#4B5A53]">Timeline</h3>
      <ol className="mt-1 space-y-0.5 text-sm">
        {events.map((e) => (
          <li key={e.id}><span className="font-mono text-xs text-[#4B5A53]">{time(e.at)}</span> {e.automatic && <span className="rounded bg-[#EEF1EF] px-1.5 text-[11px] font-semibold text-[#4B5A53]">automatic</span>} {e.what} <span className="text-xs text-[#6B7872]">· {e.actor}</span></li>
        ))}
      </ol>
    </div>
  );
}
