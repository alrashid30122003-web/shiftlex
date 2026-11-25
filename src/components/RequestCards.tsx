// The manager's cards for three kinds of worker request, inside the "Requests" box of the schedule (one list with the
// holiday, leave-early and lending cards): a swap both workers agreed to, days someone can't work, and a certificate or
// a change of personal data. Each has Approve and Say no; a no needs a reason, because the worker reads it.
// The words are in the manager's language (src/lib/request-card-texts.ts).
import type { DataRow, DaysRow, SwapRow } from '@/lib/requests';
import { texts as workerTexts } from '@/lib/worker-texts';
import { requestCardTexts, type RequestCardTexts } from '@/lib/request-card-texts';
import { answerData, answerDays, answerSwapRequest } from '@/app/schedule/actions';

const card = 'mt-2 rounded-lg border border-[#C4D4F2] bg-white p-3';

function Answer({ id, yes, no, yesLabel, blockYes, t }: {
  id: string; yes: (form: FormData) => void | Promise<void>; no: (form: FormData) => void | Promise<void>; yesLabel?: string; blockYes?: string | null; t: RequestCardTexts;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {blockYes ? <span className="text-xs font-semibold text-[#8F2414]">{blockYes}</span>
        : <button formAction={yes} className="rounded-md bg-[#1F4489] px-3 py-1.5 text-xs font-semibold text-white">{yesLabel ?? t.approve}</button>}
      <input name={`req_reason_${id}`} placeholder={t.reasonPh} aria-label={t.reasonAria}
        className="min-w-[220px] flex-1 rounded-md border border-[#C9D3CE] bg-white px-2 py-1.5 text-xs" />
      <button formAction={no} className="rounded-md border border-[#1F4489] px-3 py-1.5 text-xs font-semibold text-[#1F4489]">{t.sayNo}</button>
    </div>
  );
}

export function SwapCard({ r, lang = 'en' }: { r: SwapRow & { problemNow: string | null }; lang?: string }) {
  const t = requestCardTexts(lang), w8 = workerTexts(lang);
  return (
    <div className={card}>
      <div>{t.swap(r.worker_name, r.colleague_name, w8.dayShort(r.my_day), r.my_time, w8.dayShort(r.their_day), r.their_time)}</div>
      <div className={`mt-0.5 text-[13px] ${r.problemNow ? 'font-semibold text-[#8F2414]' : 'text-[#1D6B3E]'}`}>
        {r.problemNow ? t.swapBroken(r.problemNow) : t.swapOk}
      </div>
      <Answer t={t} id={r.id} yes={answerSwapRequest.bind(null, r.id, true)} no={answerSwapRequest.bind(null, r.id, false)} blockYes={r.problemNow ? t.swapBlocked : null} />
    </div>
  );
}

export function DaysCard({ r, lang = 'en' }: { r: DaysRow & { planned: string[] }; lang?: string }) {
  const t = requestCardTexts(lang), w8 = workerTexts(lang);
  const span = r.from_day === r.to_day ? w8.dateOnly(r.from_day) : `${w8.dateOnly(r.from_day)} – ${w8.dateOnly(r.to_day)}`;
  return (
    <div className={card}>
      <div><b>{t.cantWork(r.worker_name, span)}</b>{r.reason ? <> · “{r.reason}”</> : ` · ${t.noReason}`}
        {r.wants_extra && <span className="ml-1 whitespace-nowrap rounded-full bg-[#E2F2EE] px-2 py-px text-[11px] font-bold text-[#0A5449]">{t.extra}</span>}</div>
      {r.planned.length > 0
        ? <div className="mt-0.5 text-[13px] font-semibold text-[#7A4B00]">{t.plannedOn(r.planned.map((d) => w8.dayShort(d)).join(', '))}</div>
        : <div className="mt-0.5 text-[13px] text-[#4B5A53]">{t.notPlanned}</div>}
      <Answer t={t} id={r.id} yes={answerDays.bind(null, r.id, true)} no={answerDays.bind(null, r.id, false)} />
    </div>
  );
}

export function DataCard({ r, lang = 'en' }: { r: DataRow & { now: string | null; code: string }; lang?: string }) {
  const t = requestCardTexts(lang);
  return (
    <div className={card}>
      <div><b>{r.worker_name}</b> <span className="font-mono text-xs text-[#4B5A53]">{r.code}</span> <b>{t.asks(r.kind)}</b>
        {r.kind === 'certificate' && r.note ? t.forWhat(r.note) : null}</div>
      {r.kind !== 'certificate' && (
        <div className="mt-0.5 break-words text-[13px] text-[#4B5A53]">{t.now} {r.now ?? t.notGiven} → <b className="text-[#15201B]">{r.new_value}</b>
          {r.kind === 'bank_account' && <span>{t.ibanOk}</span>}</div>
      )}
      {r.kind === 'certificate' && <div className="mt-0.5 text-[13px] text-[#4B5A53]">{t.certHint}</div>}
      <Answer t={t} id={r.id} yes={answerData.bind(null, r.id, true)} no={answerData.bind(null, r.id, false)} yesLabel={r.kind === 'certificate' ? t.approveCert : t.approveChange} />
    </div>
  );
}
