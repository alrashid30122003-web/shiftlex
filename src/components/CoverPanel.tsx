// "Find replacement" for a shift with nobody on it: who is sick, the people who can take it (best first) with their
// Labour Code check, the current offer and everything that happened so far (by people and automatically).
import { dayLabel, hm } from '@/lib/dates';
import type { Candidate } from '@/lib/cover';
import type { Row } from '@/lib/db';
import { W, plain } from '@/lib/words';
import { offerCover } from '@/app/schedule/actions';
import { Help } from './Help';
import { RuleLine } from './RuleCard';

const time = (t: Date) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
const asked: Record<string, string> = {
  pending: 'offer waiting', awaiting_approval: 'waiting for approval', accepted: 'accepted', declined: 'declined', expired: 'no answer', refused: 'lending refused',
};

export function CoverPanel({ cover, candidates, offers, events, deadline, letter, monday, msg = null }: {
  cover: Row; candidates: Candidate[]; offers: Row[]; events: Row[]; deadline: Row | undefined; letter: string; monday: string;
  msg?: string | null;   // the answer to the last button pressed here, shown inside the panel where the manager is looking
}) {
  const active = offers.find((o) => o.status === 'pending' || o.status === 'awaiting_approval');
  const done = cover.status === 'covered';
  return (
    <div id="cover" className="mb-4 scroll-mt-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center text-xs font-semibold text-[#0B6B5E]">{done ? W.replacementFound : W.findReplacement} · a replacement is always asked, never ordered<Help topic="replacement" /></div>
          <div className="text-lg font-bold">{cover.station} <span className="font-mono text-sm font-medium text-[#4B5A53]">{cover.zone}</span> · {dayLabel(cover.day)} · {hm(cover.start_time)}–{hm(cover.end_time)}</div>
          {deadline && <div className="text-xs text-[#7A4B00]">{W.SodraNotice} is due {dayLabel(deadline.due)} · {plain(deadline.about)}</div>}
        </div>
        <a href={`/schedule?branch=${letter}&week=${monday}`} className="text-sm font-semibold text-[#4B5A53] hover:underline">Close</a>
      </div>

      {msg && <p role="status" className="mt-3 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-3 py-2 text-sm text-[#0A5449]">{msg}</p>}

      {active && <p className="mt-3 rounded-lg bg-[#E2F2EE] px-3 py-2 text-sm text-[#0A5449]">
        {active.status === 'pending'
          ? <>Waiting for <b>{active.full_name}</b> to answer · until {time(active.expires_at)}. If there is no answer, the next person is asked automatically.</>
          : <>Waiting for Manager {active.branch ?? 'of the other restaurant'} to approve lending <b>{active.full_name}</b>{String(active.full_name).endsWith('.') ? '' : '.'} If Manager {active.branch ?? ''} says no, the next person is asked.</>}
        <span className="mt-0.5 block text-xs">Only one person is asked at a time, so two people can never both say yes. That is why the other buttons are hidden until this answer comes.</span>
      </p>}

      {!done && (
        <form>
          <input type="hidden" name="branch" value={letter} /><input type="hidden" name="week" value={monday} />
          <ul className="mt-3 divide-y divide-[#EEF1EF] text-sm">
            {candidates.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-6 font-mono text-xs text-[#4B5A53]">{i + 1}.</span>
                <span className="w-44 font-semibold">{c.full_name} <span className="font-mono text-xs font-medium text-[#4B5A53]">{c.code}</span></span>
                <span className="w-64 text-xs text-[#4B5A53]">{plain(c.tierLabel)} · {c.hours} h in these two weeks{c.wantsExtra ? <b className="text-[#0A5449]"> · wants extra shifts</b> : ''}</span>
                {c.away ? <span className="text-xs text-[#6B7872]">sick or on leave — not offered</span>
                  : c.cantWork ? <span className="text-xs text-[#6B7872]">said they can’t work this day — not offered</span>
                  : c.problems.length === 0 ? <span className="rounded-full bg-[#D7EEDF] px-2 py-px text-[11px] font-bold text-[#1D6B3E]">OK · {W.allRulesOk}</span>
                  : <span className="flex max-w-[560px] flex-col gap-0.5">{c.problems.map((v, j) => <RuleLine key={j} v={v} />)}</span>}
                <span className="ml-auto">
                  {c.asked ? <span className="text-xs font-semibold text-[#4B5A53]">{asked[c.asked]}</span>
                    : !c.away && !c.cantWork && c.problems.length === 0 && !active && (
                      <button formAction={offerCover.bind(null, cover.id, c.id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${c.tier === 3 ? 'border border-[#0B6B5E] text-[#0B6B5E]' : 'bg-[#0B6B5E] text-white'}`}>
                        {c.tier === 3 ? `Ask Manager ${c.branch} to lend` : `Offer to ${c.full_name}`}
                      </button>
                    )}
                </span>
              </li>
            ))}
            {candidates.length === 0 && <li className="py-2 text-[#4B5A53]">Nobody else works at this station or is trained for it. Train someone, or add a worker on the Staff page.</li>}
          </ul>
        </form>
      )}

      <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-[#4B5A53]">What happened so far</h3>
      <ol className="mt-1 space-y-0.5 text-sm">
        {events.map((e) => (
          <li key={e.id}><span className="font-mono text-xs text-[#4B5A53]">{time(e.at)}</span> {e.automatic && <span className="rounded bg-[#EEF1EF] px-1.5 text-[11px] font-semibold text-[#4B5A53]">automatic</span>} {plain(e.what)} <span className="text-xs text-[#6B7872]">· {e.actor}</span></li>
        ))}
        {events.length === 0 && <li className="text-[#4B5A53]">Nothing has happened yet.</li>}
      </ol>
    </div>
  );
}
