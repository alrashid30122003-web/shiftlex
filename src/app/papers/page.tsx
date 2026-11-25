export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { LangSwitch } from '@/components/LangSwitch';
import { WorkerTabs } from '@/components/WorkerTabs';
import { getClock } from '@/lib/clock';
import { loadPapers } from '@/lib/papers';
import { texts } from '@/lib/worker-texts';
import { plain } from '@/lib/words';
import { readContract } from '@/app/me/actions';

const isoDay = (t: Date | string) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Vilnius' });

// "My papers" (phone): the contract with its four facts on top, then the papers that have a last day, each in one
// plain sentence with a button to add the new one by taking a photo. The worker sees only her own.
export default async function MyPapers({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const { msg } = await searchParams;
  const { today, data } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    return { today, data: await loadPapers(q, s.workerId!, today) };
  });
  if (!data) return <p className="p-8">Not found.</p>;
  const { worker: w, contracts, papers, average, certificates } = data;
  const [current, ...older] = contracts;
  const fact = 'flex justify-between gap-3 border-b border-[#EEF1EF] py-2 text-sm last:border-0';
  const line = (p: (typeof papers)[number]) => {
    const what = t.paper(p.kind);
    return p.days === null ? t.paperNoDate(what) : p.days < 0 ? t.paperExpired(what, -p.days) : p.days === 0 ? t.paperExpiresToday(what)
      : p.days <= 60 ? t.paperExpiresIn(what, p.days) : t.paperFine(what, t.dateYear(p.expires!));
  };
  const tone = (days: number | null) => (days === null ? 'border-[#DCE3DF] bg-white' : days <= 30 ? 'border-[#E8B4A8] bg-[#FDF3F0]' : days <= 60 ? 'border-[#EBD3AE] bg-[#FFF8EC]' : 'border-[#DCE3DF] bg-white');

  return (
    <>
      <Header session={s} current="/me" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <LangSwitch lang={s.lang} back="/papers" label={t.languageLabel} />
        <h1 className="mb-3 text-2xl font-bold">{t.papersTitle}</h1>
        {msg && <p role="status" className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(msg)}</p>}

        <section id="contract" className="rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <h2 className="font-bold">{t.contract}</h2>
          <dl className="mt-1">
            <div className={fact}><dt className="text-[#4B5A53]">{t.job}</dt><dd className="text-right font-semibold">{w.station ?? t.notEntered}</dd></div>
            <div className={fact}><dt className="text-[#4B5A53]">{t.started}</dt><dd className="text-right font-semibold">{w.started ? t.dateYear(w.started) : t.notEntered}</dd></div>
            <div className={fact}><dt className="text-[#4B5A53]">{t.hoursLine}</dt><dd className="text-right font-semibold">{t.hoursAverage(w.pattern, average)}</dd></div>
            <div className={fact}><dt className="text-[#4B5A53]">{t.type}</dt><dd className="text-right font-semibold">{w.contract_type === 'fixed' ? t.fixedUntil(w.contract_until ? t.dateYear(w.contract_until) : null) : t.permanent}</dd></div>
          </dl>
          {!current && <p className="mt-2 text-sm text-[#4B5A53]">{t.contractNone}</p>}
          {current && (
            <div className={`mt-3 rounded-xl border px-3 py-3 ${current.read_at ? 'border-[#DCE3DF]' : 'border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8]'}`}>
              {!current.read_at && <div className="mb-1 text-sm font-bold text-[#0B6B5E]">{t.pleaseRead}</div>}
              <a href={`/papers/${current.id}`} target="_blank" rel="noopener" className="flex min-h-[48px] items-center justify-center rounded-xl bg-[#0B6B5E] px-3 text-sm font-semibold text-white">{t.openContract}</a>
              <div className="mt-1 text-xs text-[#4B5A53]">{t.addedOn(t.dateYear(isoDay(current.uploaded_at)))}</div>
              {current.read_at
                ? <div className="mt-1 text-xs font-semibold text-[#1D6B3E]">{t.readOn(t.dateYear(isoDay(current.read_at)))}</div>
                : <form action={readContract.bind(null, current.id)} className="mt-2"><button className="min-h-[48px] w-full rounded-xl border-[1.5px] border-[#0B6B5E] bg-white text-sm font-semibold text-[#0B6B5E]">{t.iveRead}</button></form>}
            </div>
          )}
          {older.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="inline-flex min-h-[36px] cursor-pointer items-center font-semibold text-[#4B5A53]">{t.olderContracts} ({older.length})</summary>
              <ul className="mt-1 grid gap-1">
                {older.map((c) => <li key={c.id}><a href={`/papers/${c.id}`} target="_blank" rel="noopener" className="text-[#0B6B5E] underline">{t.addedOn(t.dateYear(isoDay(c.uploaded_at)))}</a></li>)}
              </ul>
            </details>
          )}
        </section>

        <section id="documents" className="mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <h2 className="font-bold">{t.documents}</h2>
          <ul className="mt-2 grid gap-2">
            {papers.map((p) => (
              <li key={p.kind} className={`rounded-xl border px-3 py-3 ${tone(p.days)}`}>
                <div className="text-sm font-semibold">{line(p)}</div>
                {p.has_file && p.file_id && <a href={`/papers/${p.file_id}`} target="_blank" rel="noopener" className="mt-1 inline-flex min-h-[36px] items-center text-sm text-[#0B6B5E] underline">{t.seePhoto}</a>}
                {/* a plain form (no script needed): the phone's camera opens for the photo */}
                <details className="mt-1" open={p.days !== null && p.days <= 30}>
                  <summary className="inline-flex min-h-[40px] cursor-pointer items-center text-sm font-semibold text-[#0B6B5E]">{t.uploadNew}</summary>
                  <form action="/papers/upload" method="post" encType="multipart/form-data" className="mt-1 grid gap-2">
                    <input type="hidden" name="kind" value={p.kind} /><input type="hidden" name="back" value="/papers" />
                    <label className="text-xs font-semibold">{t.takePhoto}
                      <input type="file" name="file" required accept="image/*,application/pdf" capture="environment" className="mt-1 block w-full text-sm" />
                    </label>
                    <label className="text-xs font-semibold">{t.validUntil}
                      <input type="date" name="expires" required min={today} className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3" />
                    </label>
                    <button className="min-h-[48px] rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white">{t.sendPaper}</button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        </section>
        {/* work certificates the manager made on her request (Requests → Certificate or my details) */}
        {certificates.length > 0 && (
          <section id="certificates" className="mt-4 scroll-mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
            <h2 className="font-bold">{t.certTitle}</h2>
            <ul className="mt-1 grid gap-1 text-sm">
              {certificates.map((c) => <li key={c.id}><a href={`/papers/${c.id}`} target="_blank" rel="noopener" className="inline-flex min-h-[40px] items-center text-[#0B6B5E] underline">{t.addedOn(t.dateYear(isoDay(c.uploaded_at)))}</a></li>)}
            </ul>
          </section>
        )}
        <p className="mt-4 text-xs text-[#4B5A53]">{t.papersPrivate}</p>
      </main>
      <WorkerTabs session={s} current="documents" />
    </>
  );
}
