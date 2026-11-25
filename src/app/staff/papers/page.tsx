export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { getClock } from '@/lib/clock';
import { loadPapers, PAPER_KINDS } from '@/lib/papers';
import { daysUntil } from '@/lib/worker';
import { texts } from '@/lib/worker-texts';
import { plain } from '@/lib/words';
import { LawLink } from '@/components/LawLink';
import { papersManagerTexts } from '@/lib/papers-manager-texts';
import { removeFile, saveFacts, setCheck } from './actions';

const when = (t: Date, lang: string) => new Date(t).toLocaleString(lang === 'lt' ? 'lt-LT' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// One worker's papers, for the manager (reached from Staff → Papers): the facts of the contract, the contract file
// (the worker is asked to press "I've read it" and the time is shown here), and the papers that have a last day.
// The database lets a manager open only the people of their own restaurant.
export default async function StaffPapers({ searchParams }: { searchParams: Promise<{ worker?: string; msg?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const { worker: id, msg } = await searchParams;
  const t = texts(s.lang), m = papersManagerTexts(s.lang);
  const found = /^[0-9a-f-]{36}$/.test(id ?? '') ? await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    const data = await loadPapers(q, id!, today);
    if (!data) return null;
    const dates = await q<{ kind: string; file_id: string | null; expires: string | null; has_file: boolean; by_worker: boolean }>(
      'select kind, file_id, expires::text as expires, has_file, by_worker from v_paper_dates where worker_id = $1', [id]);
    const [{ left }] = await q<{ left: number | null }>('select holiday_left($1, $2)::float as left', [id, Number(today.slice(0, 4))]);
    const checks = await q<{ kind: string; done_on: string | null; next_by: string }>(
      'select distinct on (kind) kind, done_on::text as done_on, next_by::text as next_by from worker_checks where worker_id = $1 order by kind, entered_at desc, id', [id]);
    return { today, data, dates, left, checks };
  }) : null;
  if (!found) return <p className="p-8">{m.workerNotFound}</p>;
  const { today, data: { worker: w, contracts, average }, dates, left, checks } = found;
  const input = 'rounded-lg border border-[#C9D3CE] bg-white px-3 py-2 text-sm';
  const box = 'rounded-xl border border-[#DCE3DF] bg-white p-4';
  // "Remove" in two steps (no accident): the word opens the question, the red button removes the file for good
  const remove = (fileId: string, what: string) => (
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold text-[#8F2414] hover:underline">{m.remove}</summary>
      <form action={removeFile.bind(null, id!, fileId)} className="mt-1 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] p-2">
        <p className="mb-1.5 text-[#8F2414]">{m.removeSure(what)}</p>
        <button className="rounded-md bg-[#C2412C] px-3 py-1.5 text-xs font-semibold text-white">{m.removeYes}</button>
      </form>
    </details>
  );

  return (
    <>
      <Header session={s} current="/staff" />
      <main className="mx-auto w-full max-w-[860px] px-4 py-7 sm:px-8">
        <a href={`/staff?branch=${w.branch}`} className="text-sm font-semibold text-[#0B6B5E] hover:underline">{m.back}</a>
        <h1 className="mb-1 mt-1 text-[26px] font-bold leading-tight tracking-tight">{m.title(w.full_name)} <span className="font-mono text-base font-medium text-[#4B5A53]">{w.code}</span></h1>
        <p className="mb-4 text-sm text-[#4B5A53]">{w.station ?? m.noStation} · {t.hoursAverage(w.pattern, average)} · {m.holidayLeft(left)}. {m.onlyWorker}</p>
        {msg && <p role="status" className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(msg)}</p>}

        <section className={box}>
          <h2 className="font-bold">{m.contract}</h2>
          <form action={saveFacts.bind(null, id!)} className="mt-2 flex flex-wrap items-end gap-3 text-xs font-semibold">
            <label>{m.job}<br />
              <select name="job" defaultValue={w.job} className={input}>
                {['cook', 'dishwasher', 'bartender', 'administrator', 'other'].map((j) => <option key={j} value={j}>{t.jobName(j)}</option>)}
              </select>
            </label>
            <label>{m.started}<br /><input type="date" name="started" defaultValue={w.started ?? ''} className={input} /></label>
            <label>{m.kind}<br />
              <select name="contract_type" defaultValue={w.contract_type} className={input}><option value="permanent">{m.permanent}</option><option value="fixed">{m.fixed}</option></select>
            </label>
            <label>{m.lastDay}<br /><input type="date" name="contract_until" defaultValue={w.contract_until ?? ''} className={input} /></label>
            <label>{m.leaveDays}<br /><input type="number" name="leave_days" min={0} max={60} step={0.5} defaultValue={w.leave_days} className={`${input} w-24`} /></label>
            <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{m.save}</button>
          </form>
          <p className="mt-1 text-[11px] text-[#6B7872]">{m.leaveHint} <LawLink article="Art. 126, 138" lang={s.lang} /> {m.leaveHint2}</p>

          <form action="/papers/upload" method="post" encType="multipart/form-data" className="mt-4 flex flex-wrap items-end gap-3 border-t border-[#EEF1EF] pt-3 text-xs font-semibold">
            <input type="hidden" name="worker" value={id} /><input type="hidden" name="kind" value="contract" />
            <label>{contracts.length ? m.addChanged : m.addSigned}<br /><input type="file" name="file" required accept="application/pdf,image/*" className="mt-1 text-sm font-normal" /></label>
            <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">{m.add}</button>
          </form>
          <ul className="mt-3 divide-y divide-[#EEF1EF] text-sm">
            {contracts.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><a href={`/papers/${c.id}`} target="_blank" rel="noopener" className="font-semibold text-[#0B6B5E] hover:underline">{c.filename ?? m.contractFile}</a> <span className="text-xs text-[#4B5A53]">· {m.added(when(c.uploaded_at, s.lang))}{i === 0 ? ` · ${m.current}` : ''}</span></span>
                {c.read_at ? <span className="rounded-full bg-[#D7EEDF] px-2 py-px text-[11px] font-bold text-[#1D6B3E]">{m.readBy(when(c.read_at, s.lang))}</span>
                  : <span className="rounded-full bg-[#FFF1D6] px-2 py-px text-[11px] font-bold text-[#7A4B00]">{m.notRead}</span>}
                <span className="w-full">{remove(c.id, m.removeContract(c.filename ?? m.contractFile))}</span>
              </li>
            ))}
            {contracts.length === 0 && <li className="py-2 text-[#4B5A53]">{m.noContract}</li>}
          </ul>
        </section>


        {/* health check (E048: filed by the doctor, nothing to upload) and safety briefing: entered here by the manager */}
        <section id="checks" className={`${box} mt-5`}>
          <h2 className="font-bold">{m.checksTitle}</h2>
          <p className="text-xs text-[#4B5A53]">{m.checksHint}</p>
          <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
            {(['health', 'safety'] as const).map((kind) => {
              const c = checks.find((x) => x.kind === kind);
              const days = daysUntil(c?.next_by ?? null, today);
              return (
                <li key={kind} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>{kind === 'health' ? m.health : m.safety}</b>
                    {c ? <span className={`rounded-full px-2 py-px text-[11px] font-bold ${days! < 0 ? 'bg-[#FDECE8] text-[#8F2414]' : days! <= 60 ? 'bg-[#FFF1D6] text-[#7A4B00]' : 'bg-[#D7EEDF] text-[#1D6B3E]'}`}>{m.doneNext(c.done_on, c.next_by, days!)}</span>
                      : <span className="text-xs text-[#8F2414]">{m.missing}</span>}
                  </div>
                  <form action={setCheck.bind(null, id!, kind)} className="mt-1.5 flex flex-wrap items-end gap-3 text-xs font-semibold">
                    <label>{kind === 'health' ? m.doneOn : m.givenOn}<br /><input type="date" name="done" required max={today} className={input} /></label>
                    <label>{m.nextBy}<br /><input type="date" name="next" className={input} /></label>
                    <button className="rounded-lg border border-[#0B6B5E] px-3 py-2 text-sm font-semibold text-[#0B6B5E]">{m.save}</button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={`${box} mt-5`}>
          <h2 className="font-bold">{m.datedTitle}</h2>
          <p className="text-xs text-[#4B5A53]">{m.datedHint}</p>
          <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
            {PAPER_KINDS.map((kind) => {
              const d = dates.find((x) => x.kind === kind);
              const days = daysUntil(d?.expires ?? null, today);
              return (
                <li key={kind} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="capitalize">{t.paper(kind)}</b>
                    {d?.expires ? <span className={`rounded-full px-2 py-px text-[11px] font-bold ${days! < 0 ? 'bg-[#FDECE8] text-[#8F2414]' : days! <= 60 ? 'bg-[#FFF1D6] text-[#7A4B00]' : 'bg-[#D7EEDF] text-[#1D6B3E]'}`}>{days! < 0 ? m.ranOut(-days!) : m.validUntil(d.expires, days!)}</span>
                      : <span className="text-xs text-[#4B5A53]">{m.noDate}</span>}
                    {d?.has_file && d.file_id && <a href={`/papers/${d.file_id}`} target="_blank" rel="noopener" className="text-xs font-semibold text-[#0B6B5E] hover:underline">{m.openFile(d.by_worker)}</a>}
                    {d?.file_id && remove(d.file_id, d.has_file ? m.removeFileAndDate(t.paper(kind)) : m.removeDate(t.paper(kind)))}
                  </div>
                  <form action="/papers/upload" method="post" encType="multipart/form-data" className="mt-1.5 flex flex-wrap items-end gap-3 text-xs font-semibold">
                    <input type="hidden" name="worker" value={id} /><input type="hidden" name="kind" value={kind} />
                    <label>{m.until}<br /><input type="date" name="expires" defaultValue={d?.expires ?? ''} className={input} /></label>
                    <label>{m.file}<br /><input type="file" name="file" accept="application/pdf,image/*" className="mt-1 text-sm font-normal" /></label>
                    <button className="rounded-lg border border-[#0B6B5E] px-3 py-2 text-sm font-semibold text-[#0B6B5E]">{m.save}</button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
    </>
  );
}
