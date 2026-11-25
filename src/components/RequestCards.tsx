// The manager's cards for three kinds of worker request, inside the "Requests" box of the schedule (one list with the
// holiday, leave-early and lending cards): a swap both workers agreed to, days someone can't work, and a certificate or
// a change of personal data. Each has Approve and Say no; a no needs a reason, because the worker reads it.
import { dayLabel, dayMonth } from '@/lib/dates';
import type { DataKind, DataRow, DaysRow, SwapRow } from '@/lib/requests';
import { answerData, answerDays, answerSwapRequest } from '@/app/schedule/actions';

const card = 'mt-2 rounded-lg border border-[#C4D4F2] bg-white p-3';
const span = (a: string, b: string) => (a === b ? dayMonth(a) : `${dayMonth(a)} – ${dayMonth(b)}`);

function Answer({ id, yes, no, yesLabel = 'Approve', blockYes }: {
  id: string; yes: (form: FormData) => void | Promise<void>; no: (form: FormData) => void | Promise<void>; yesLabel?: string; blockYes?: string | null;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {blockYes ? <span className="text-xs font-semibold text-[#8F2414]">{blockYes}</span>
        : <button formAction={yes} className="rounded-md bg-[#1F4489] px-3 py-1.5 text-xs font-semibold text-white">{yesLabel}</button>}
      <input name={`req_reason_${id}`} placeholder="Reason, if you say no (the worker reads it)" aria-label="Reason, if you say no"
        className="min-w-[220px] flex-1 rounded-md border border-[#C9D3CE] bg-white px-2 py-1.5 text-xs" />
      <button formAction={no} className="rounded-md border border-[#1F4489] px-3 py-1.5 text-xs font-semibold text-[#1F4489]">Say no</button>
    </div>
  );
}

export function SwapCard({ r }: { r: SwapRow & { problemNow: string | null } }) {
  return (
    <div className={card}>
      <div><b>{r.worker_name}</b> and <b>{r.colleague_name}</b> want to <b>swap</b>: {r.colleague_name} works {dayLabel(r.my_day)} ({r.my_time}),
        {' '}{r.worker_name} works {dayLabel(r.their_day)} ({r.their_time}). Both agree.</div>
      <div className={`mt-0.5 text-[13px] ${r.problemNow ? 'font-semibold text-[#8F2414]' : 'text-[#1D6B3E]'}`}>
        {r.problemNow ? `The schedule changed since; now the swap breaks a rule: ${r.problemNow}` : 'Checked again now: both weeks keep every work-time rule.'}
      </div>
      <Answer id={r.id} yes={answerSwapRequest.bind(null, r.id, true)} no={answerSwapRequest.bind(null, r.id, false)}
        blockYes={r.problemNow ? 'Cannot be approved while it breaks a rule.' : null} />
    </div>
  );
}

export function DaysCard({ r }: { r: DaysRow & { planned: string[] } }) {
  return (
    <div className={card}>
      <div><b>{r.worker_name}</b> <b>can’t work</b> {span(r.from_day, r.to_day)}{r.reason ? <> · “{r.reason}”</> : ' · no reason given'}
        {r.wants_extra && <span className="ml-1 whitespace-nowrap rounded-full bg-[#E2F2EE] px-2 py-px text-[11px] font-bold text-[#0A5449]">would like extra shifts on other days</span>}</div>
      {r.planned.length > 0
        ? <div className="mt-0.5 text-[13px] font-semibold text-[#7A4B00]">Already planned on {r.planned.map(dayLabel).join(', ')}. Approving does not remove these shifts: change them on the schedule.</div>
        : <div className="mt-0.5 text-[13px] text-[#4B5A53]">Not planned on these days. If you approve, nobody will offer them shifts on these days.</div>}
      <Answer id={r.id} yes={answerDays.bind(null, r.id, true)} no={answerDays.bind(null, r.id, false)} />
    </div>
  );
}

const WHAT: Record<DataKind, string> = { certificate: 'a work certificate', phone: 'a new phone number', bank_account: 'a new bank account', address: 'a new address' };
export function DataCard({ r }: { r: DataRow & { now: string | null; code: string } }) {
  return (
    <div className={card}>
      <div><b>{r.worker_name}</b> <span className="font-mono text-xs text-[#4B5A53]">{r.code}</span> asks for <b>{WHAT[r.kind]}</b>
        {r.kind === 'certificate' ? (r.note ? <> · for: “{r.note}”</> : '') : null}</div>
      {r.kind !== 'certificate' && (
        <div className="mt-0.5 break-words text-[13px] text-[#4B5A53]">Now: {r.now ?? 'not given'} → <b className="text-[#15201B]">{r.new_value}</b>
          {r.kind === 'bank_account' && <span> (the check digits of this IBAN are correct)</span>}</div>
      )}
      {r.kind === 'certificate' && <div className="mt-0.5 text-[13px] text-[#4B5A53]">Approve makes the certificate (PDF, in Lithuanian) and puts it in the worker’s Documents.</div>}
      <Answer id={r.id} yes={answerData.bind(null, r.id, true)} no={answerData.bind(null, r.id, false)} yesLabel={r.kind === 'certificate' ? 'Approve and make it' : 'Confirm the change'} />
    </div>
  );
}
