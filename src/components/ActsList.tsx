// The hours acts between the companies of a group: number, who lent to whom, the hours, who has confirmed, the PDF,
// and a Confirm button for each side the person may still confirm for. Used on Month end and on All branches.
import { actStatus, type Act } from '@/lib/acts';
import { monthLabel } from '@/lib/month';
import { confirmAct } from '@/app/acts/actions';

export function ActsList({ acts, mayConfirm, backTo, showMonth = false }: {
  acts: Act[];
  mayConfirm: (letter: string) => boolean;   // may this person confirm for the restaurant with this letter?
  backTo: string;                            // where the Confirm button returns to
  showMonth?: boolean;
}) {
  const said = (c: Act['fromConfirmed'], letter: string) => (c ? <>confirmed by <b>{c.by}</b>, {c.at}</> : <>Manager {letter} has not confirmed yet</>);
  return (
    <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
      {acts.map((a) => {
        const done = Boolean(a.fromConfirmed && a.toConfirmed);
        const sides = ([['from', a.from.letter, a.fromConfirmed], ['to', a.to.letter, a.toConfirmed]] as const).filter(([, letter, c]) => !c && mayConfirm(letter));
        return (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
            <div className="min-w-0">
              <div>
                <b>Hours act {a.number}</b> · {a.from.name} lent {a.hours} h to {a.to.name}{showMonth ? ` · ${monthLabel(a.month)}` : ''}
                <span className={`ml-2 whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold ${done ? 'bg-[#D7EEDF] text-[#1D6B3E]' : 'bg-[#FFF1D6] text-[#7A4B00]'}`}>{actStatus(a)}</span>
              </div>
              <div className="text-xs text-[#4B5A53]">Lent ({a.from.letter}): {said(a.fromConfirmed, a.from.letter)} · Received ({a.to.letter}): {said(a.toConfirmed, a.to.letter)}</div>
            </div>
            <form className="flex flex-wrap items-center gap-2">
              {sides.map(([side, letter]) => (
                <button key={side} formAction={confirmAct.bind(null, a.id, side, backTo)} className="rounded-lg bg-[#0B6B5E] px-3 py-1 text-xs font-semibold text-white">Confirm for branch {letter}</button>
              ))}
              <a href={`/acts/${a.id}`} className="rounded-lg border border-[#0B6B5E] px-3 py-1 text-xs font-semibold text-[#0B6B5E]">Open the PDF</a>
              <a href={`/acts/${a.id}/print`} className="rounded-lg border border-[#0B6B5E] px-3 py-1 text-xs font-semibold text-[#0B6B5E]">Print / save as PDF</a>
            </form>
          </li>
        );
      })}
    </ul>
  );
}
