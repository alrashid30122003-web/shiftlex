export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { LangSwitch } from '@/components/LangSwitch';
import { WorkerTabs } from '@/components/WorkerTabs';
import { getClock } from '@/lib/clock';
import { loadPapers, type Item } from '@/lib/papers';
import { loadRecords } from '@/lib/records';
import { texts } from '@/lib/worker-texts';
import { plain } from '@/lib/words';
import { readContract } from '@/app/me/actions';

const isoDay = (t: Date | string) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Vilnius' });

// "Documents" (phone): the contract with its facts and "Open contract" on top; then "What you need for work" — the
// contract, health check, hygiene certificate, first-aid certificate, safety briefing and (non-EU only) residence
// permit, each ✔ valid / ⚠ expires in N days / ✘ missing, the ones needing action first; then "My records" (extra
// shifts, swaps, hours in other restaurants, hours by month) with Print / save PDF. The worker sees only her own,
// and every opening of a file is written down.
export default async function MyPapers({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const { msg } = await searchParams;
  const { today, data, rec, views } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    return {
      today,
      data: await loadPapers(q, s.workerId!, today),
      rec: await loadRecords(q, s.workerId!, today),
      views: await q<{ o_at: Date; o_who: string; o_kind: string }>('select * from views_of_my_files() limit 10'),
    };
  });
  if (!data) return <p className="p-8">Not found.</p>;
  const { worker: w, contracts, items, average, certificates } = data;
  const [current, ...older] = contracts;
  const dy = (d: string) => t.dateYear(d);
  const fact = 'flex justify-between gap-3 border-b border-[#EEF1EF] py-2 text-sm last:border-0';
  const due = (i: Item) => i.kind === 'health' || i.kind === 'safety';   // these are due, not expiring
  const status = (i: Item) => (i.status === 'missing' ? t.stMissing
    : i.status === 'expired' ? (due(i) ? t.stOverdue(-(i.days ?? 0)) : t.stExpired(-(i.days ?? 0)))
    : i.status === 'soon' ? (due(i) ? t.stDue(i.days ?? 0) : t.stSoon(i.days ?? 0)) : t.stValid(i.date ? dy(i.date) : null));
  const tone = (i: Item) => (i.status === 'missing' || i.status === 'expired' ? 'border-[#E8B4A8] bg-[#FDF3F0]' : i.status === 'soon' ? 'border-[#EBD3AE] bg-[#FFF8EC]' : 'border-[#DCE3DF] bg-white');
  const ink = (i: Item) => (i.status === 'missing' || i.status === 'expired' ? 'text-[#8F2414]' : i.status === 'soon' ? 'text-[#7A4B00]' : 'text-[#1D6B3E]');
  const h = (n: number) => t.hours(n);
  const box = 'mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5';

  return (
    <>
      <Header session={s} current="/me" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <LangSwitch lang={s.lang} back="/papers" label={t.languageLabel} />
        <h1 className="mb-3 text-2xl font-bold">{t.papersTitle}</h1>
        {msg && <p role="status" className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(msg)}</p>}

        {/* ---------- the contract ---------- */}
        <section id="contract" className="scroll-mt-4 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-3.5">
          <h2 className="font-bold">{t.contract}</h2>
          <dl className="mt-1">
            <div className={fact}><dt className="text-[#4B5A53]">{t.job}</dt><dd className="text-right font-semibold">{t.jobLine(t.jobName(w.job), w.station)}</dd></div>
            <div className={fact}><dt className="text-[#4B5A53]">{t.started}</dt><dd className="text-right font-semibold">{w.started ? dy(w.started) : t.notEntered}</dd></div>
            <div className={fact}><dt className="text-[#4B5A53]">{t.hoursLine}</dt><dd className="text-right font-semibold">{t.hoursAverage(w.pattern, average)}</dd></div>
            <div className={fact}><dt className="text-[#4B5A53]">{t.type}</dt><dd className="text-right font-semibold">{w.contract_type === 'fixed' ? t.fixedUntil(w.contract_until ? dy(w.contract_until) : null) : t.permanent}</dd></div>
          </dl>
          {!current && <p className="mt-2 text-sm text-[#4B5A53]">{t.contractNone}</p>}
          {current && (
            <div className={`mt-3 rounded-xl border px-3 py-3 ${current.read_at ? 'border-[#DCE3DF]' : 'border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8]'}`}>
              {/* a new version from the manager: the worker says she has read it; the time is kept */}
              {!current.read_at && <div className="mb-1 text-sm font-bold text-[#0B6B5E]">{older.length ? t.contractUpdated : t.pleaseRead}</div>}
              <a href={`/papers/${current.id}`} target="_blank" rel="noopener" className="flex min-h-[48px] items-center justify-center rounded-xl bg-[#0B6B5E] px-3 text-sm font-semibold text-white">{t.openContract}</a>
              <div className="mt-1 text-xs text-[#4B5A53]">{t.addedOn(dy(isoDay(current.uploaded_at)))}</div>
              {current.read_at
                ? <div className="mt-1 text-xs font-semibold text-[#1D6B3E]">✓ {t.readOn(dy(isoDay(current.read_at)))}</div>
                : <form action={readContract.bind(null, current.id)} className="mt-2"><button className="min-h-[48px] w-full rounded-xl border-[1.5px] border-[#0B6B5E] bg-white text-sm font-semibold text-[#0B6B5E]">{t.iveRead}</button></form>}
            </div>
          )}
          {older.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="inline-flex min-h-[36px] cursor-pointer items-center font-semibold text-[#4B5A53]">{t.olderContracts} ({older.length})</summary>
              <ul className="mt-1 grid gap-1">
                {older.map((c) => <li key={c.id}><a href={`/papers/${c.id}`} target="_blank" rel="noopener" className="text-[#0B6B5E] underline">{t.addedOn(dy(isoDay(c.uploaded_at)))}</a></li>)}
              </ul>
            </details>
          )}
        </section>

        {/* ---------- what you need for work: needing action first ---------- */}
        <section id="documents" className={`${box} scroll-mt-4`}>
          <span id="checks" className="block scroll-mt-4" />
          <h2 className="font-bold">{t.needTitle}</h2>
          <ul className="mt-2 grid gap-2">
            {items.map((i) => (
              <li key={i.kind} className={`rounded-xl border px-3 py-3 ${tone(i)}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-sm font-bold">{t.itemName(i.kind)}</span>
                  <span className={`text-sm font-semibold ${ink(i)}`}>{status(i)}</span>
                </div>
                {/* what to do, in one sentence */}
                {i.status === 'missing' && <p className="mt-1 text-sm">{i.by === 'worker' ? t.missingPhoto : t.missingBy(i.kind)}</p>}
                {i.status === 'expired' && i.by === 'worker' && <p className="mt-1 text-sm">{t.expiredPhoto}</p>}
                {i.kind === 'contract' && i.status !== 'missing' && <p className="mt-1 text-sm text-[#4B5A53]">{t.contractOnFile} · <a href="#contract" className="underline">{t.openContract}</a></p>}
                {(i.kind === 'health' || i.kind === 'safety') && i.date && <p className="mt-1 text-sm text-[#4B5A53]">{t.doneNext(i.done ? dy(i.done) : null, dy(i.date))}</p>}
                {i.kind === 'health' && <p className="text-xs text-[#6B7872]">{t.e048}</p>}
                {i.kind === 'safety' && <p className="text-xs text-[#6B7872]">{t.briefingBy}</p>}
                {i.remindOn && <p className="mt-1 text-xs text-[#4B5A53]">{t.remindOn(dy(i.remindOn))}</p>}
                {i.by === 'worker' && i.has_file && i.file_id && <a href={`/papers/${i.file_id}`} target="_blank" rel="noopener" className="mt-1 inline-flex min-h-[36px] items-center text-sm text-[#0B6B5E] underline">{t.seePhoto}</a>}
                {/* a photo item: a plain form (no script needed); the phone's camera opens for the photo */}
                {i.by === 'worker' && (
                  <details className="mt-1" open={i.status !== 'valid'}>
                    <summary className="inline-flex min-h-[40px] cursor-pointer items-center text-sm font-semibold text-[#0B6B5E]">{t.uploadNew}</summary>
                    <form action="/papers/upload" method="post" encType="multipart/form-data" className="mt-1 grid gap-2">
                      <input type="hidden" name="kind" value={i.kind} /><input type="hidden" name="back" value="/papers" />
                      <label className="text-xs font-semibold">{t.takePhoto}
                        <input type="file" name="file" required accept="image/*,application/pdf" capture="environment" className="mt-1 block w-full text-sm" />
                      </label>
                      <label className="text-xs font-semibold">{t.validUntil}
                        <input type="date" name="expires" required min={today} className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3" />
                      </label>
                      <button className="min-h-[48px] rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white">{t.sendPaper}</button>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* ---------- my records ---------- */}
        <section id="records" className={`${box} scroll-mt-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">{t.recordsTitle}</h2>
            <Link href="/papers/records" className="inline-flex min-h-[40px] items-center rounded-lg border border-[#0B6B5E] px-3 text-sm font-semibold text-[#0B6B5E]">{t.printRecords}</Link>
          </div>
          <h3 className="mt-2 text-sm font-bold">{t.rMonths}</h3>
          <ul className="text-sm">{rec.months.map((m) => <li key={m.month} className="py-0.5">{t.monthLine(`${t.month(m.month)} ${m.month.slice(0, 4)}`, m.hours, m.double)}</li>)}
            {rec.months.length === 0 && <li className="text-[#4B5A53]">{t.rNone}</li>}</ul>
          <h3 className="mt-3 text-sm font-bold">{t.rOffers}</h3>
          <ul className="text-sm">{rec.offers.map((o, k) => <li key={k} className="py-0.5">{t.rOffer(t.day(o.day), `${o.start}–${o.end}`, t.pay(o.rate))}</li>)}
            {rec.offers.length === 0 && <li className="text-[#4B5A53]">{t.rNone}</li>}</ul>
          <h3 className="mt-3 text-sm font-bold">{t.rSwaps}</h3>
          <ul className="text-sm">{rec.swaps.map((x, k) => <li key={k} className="py-0.5">{t.rSwap(t.day(x.gave), t.day(x.took), x.other)}</li>)}
            {rec.swaps.length === 0 && <li className="text-[#4B5A53]">{t.rNone}</li>}</ul>
          <h3 className="mt-3 text-sm font-bold">{t.rLent}</h3>
          <ul className="text-sm">{rec.lent.map((x, k) => <li key={k} className="py-0.5">{t.rLentLine(t.day(x.day), x.restaurant ?? x.zone, `${h(x.hours)} · ${t.pay(x.rate)}`)}</li>)}
            {rec.lent.length === 0 && <li className="text-[#4B5A53]">{t.rNone}</li>}</ul>
        </section>

        {/* work certificates the manager made on her request (Requests → Certificate or my details) */}
        {certificates.length > 0 && (
          <section id="certificates" className={`${box} scroll-mt-4`}>
            <h2 className="font-bold">{t.certTitle}</h2>
            <ul className="mt-1 grid gap-1 text-sm">
              {certificates.map((c) => <li key={c.id}><a href={`/papers/${c.id}`} target="_blank" rel="noopener" className="inline-flex min-h-[40px] items-center text-[#0B6B5E] underline">{t.addedOn(dy(isoDay(c.uploaded_at)))}</a></li>)}
            </ul>
          </section>
        )}

        <p className="mt-4 text-sm text-[#15201B]">{t.filesPrivate}</p>
        <details className="mt-1 text-xs text-[#4B5A53]">
          <summary className="inline-flex min-h-[36px] cursor-pointer items-center underline">{t.whoOpened}</summary>
          <ul className="mt-1 grid gap-0.5">
            {views.map((v, k) => <li key={k}>{dy(isoDay(v.o_at))} {new Date(v.o_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' })} · {v.o_who} · {t.itemName(v.o_kind === 'holiday_request' ? 'holiday_request' : v.o_kind)}</li>)}
            {views.length === 0 && <li>{t.noViews}</li>}
          </ul>
        </details>
      </main>
      <WorkerTabs session={s} current="documents" />
    </>
  );
}
