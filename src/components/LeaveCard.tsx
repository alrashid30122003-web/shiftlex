// One "leave early / come late" request in the manager's Requests panel: what the worker asks, what they chose for
// the missing hours, who can take the remaining hours — and three answers. Plain words only; the grey line under it
// says why this person is suggested. (Lives inside the panel's <form>, so the buttons are form buttons.)
// The words are in the manager's language (src/lib/request-card-texts.ts).
import { texts as workerTexts } from '@/lib/worker-texts';
import { firstName, type LeaveCard } from '@/lib/leave';
import { requestCardTexts } from '@/lib/request-card-texts';
import { answerLeave, sayNoLeave } from '@/app/schedule/actions';

export function LeaveRequestCard({ card, changeHref, lang = 'en' }: { card: LeaveCard; changeHref: (workerId: string) => string; lang?: string }) {
  const t = requestCardTexts(lang), w8 = workerTexts(lang);
  const { request: r, split, chosen, others, rate } = card;
  const at = r.at_time.slice(0, 5), rest = `${split.rest.start}–${split.rest.end}`;
  return (
    <div className="mt-2 rounded-lg border border-[#C4D4F2] bg-white px-4 py-3">
      <p>
        {t.leave(r.worker_name, r.mode === 'leave', at, w8.dateOnly(r.day), t.choice(r.missing, split.missing))}{' '}
        {card.stale ? t.stale : chosen ? t.canTake(firstName(chosen.full_name), rest, rate >= 2) : t.nobodyTakes(rest)}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {chosen && <button formAction={answerLeave.bind(null, r.id, chosen.id)} formNoValidate className="rounded-md bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white">{t.approveTaker(firstName(chosen.full_name))}</button>}
        {!card.stale && (
          <button formAction={answerLeave.bind(null, r.id, null)} formNoValidate disabled={!card.canRunShort} title={card.canRunShort ? t.shortOk : t.shortNo}
            className="rounded-md border border-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-[#0B6B5E] disabled:cursor-not-allowed disabled:border-[#C9D3CE] disabled:text-[#9AA8A1]">{t.approveNobody}</button>
        )}
        <span className="flex items-center gap-1.5">
          <input name={`comment_${r.id}`} maxLength={200} placeholder={t.commentPh} aria-label={t.commentAria(r.worker_name)} className="w-52 rounded-md border border-[#C9D3CE] px-2 py-1 text-xs" />
          <button formAction={sayNoLeave.bind(null, r.id)} formNoValidate className="rounded-md border border-[#C2412C] px-3 py-1.5 text-xs font-semibold text-[#8F2414]">{t.sayNo}</button>
        </span>
      </div>
      {chosen && (
        <p className="mt-2 text-xs text-[#6B7872]">
          {t.why(firstName(chosen.full_name))} {t.whyTaker(chosen.tier, chosen.reserve, card.station.toLowerCase(), split.rest.start, split.rest.end)}{' '}
          {others.length > 0
            ? <>{t.others} {others.map((o) => `${firstName(o.full_name)} (${o.reserve ? t.reserveWord : ''}${t.pay(rate >= 2)})`).join(', ')} — <a href={changeHref(others[0].id)} className="font-semibold underline">{t.change}</a></>
            : t.nobodyElse}
        </p>
      )}
    </div>
  );
}
