export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { Header } from '@/components/Header';
import { LangSwitch } from '@/components/LangSwitch';
import { PrintButton } from '@/components/PrintButton';
import { MANAGER_CARDS, SHOW_ME, WORKER_CARDS, howTexts, type CardId } from '@/lib/how-texts';
import { setHowLang } from './actions';

// On paper: no menu, footer or buttons; two cards side by side, never cut between two pages. This is the user guide
// appendix of the thesis. (Plain CSS of this page only.)
const css = `
  @media print {
    @page { size: A4 portrait; margin: 14mm; }
    html, body { background: #fff !important; }
    body > footer, header, .no-print { display: none !important; }
    main.how { max-width: none !important; padding: 0 !important; }
    .how-card { break-inside: avoid; border-color: #999 !important; box-shadow: none !important; }
    .how-grid { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 8pt !important; }
    .how h2 { break-after: avoid; }
    .print-only { display: block !important; }
  }
`;

// "How do I…?": one short card per everyday situation, three numbered steps each, and "Show me" to open the right
// page. Reached from the menu under the person's name and from every "?" popup (?…#<card>).
// Managers see their cards and, below, what their workers see; a worker sees the worker cards only.
// "Show me" is only offered for the pages the person can open themself.
export default async function HowPage() {
  const s = await requireRole('worker', 'manager', 'gm');
  const t = howTexts(s.lang);
  const manager = s.role !== 'worker';
  const printed = new Date().toLocaleDateString(s.lang === 'lt' ? 'lt-LT' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Vilnius' });
  const card = (id: CardId, i: number, mine: boolean) => {
    const c = t.cards[id];
    return (
      <article key={id} id={id} className="how-card scroll-mt-4 rounded-xl border border-[#DCE3DF] bg-white p-4">
        <h3 className="font-bold leading-snug"><span className="mr-1 text-[#6B7872]">{i + 1}.</span>{c.title}</h3>
        <ol className="mt-2 space-y-1.5 text-sm">
          {c.steps.map((step, n) => (
            <li key={n} className="flex gap-2">
              <span aria-hidden="true" className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E2F2EE] text-[11px] font-bold text-[#0A5449]">{n + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        {mine && <a href={SHOW_ME[id]} className="no-print mt-3 inline-block rounded-lg border border-[#0B6B5E] px-3 py-1.5 text-sm font-semibold text-[#0B6B5E] hover:bg-[#E2F2EE]">{t.showMe} →</a>}
      </article>
    );
  };

  return (
    <>
      <Header session={s} current="/how" />
      <style>{css}</style>
      <main className="how mx-auto w-full max-w-[1000px] px-4 py-6 sm:px-8">
        <div className="no-print mb-2 flex flex-wrap items-center justify-end gap-2">
          <LangSwitch lang={s.lang} back="/how" label={t.langLabel} act={setHowLang} className="" />
          <PrintButton label={t.print} />
        </div>
        <p className="print-only hidden text-xs text-[#4B5A53]">{t.printedTitle} · {t.printedOn(printed)}</p>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t.title}</h1>
        <p className="mb-5 mt-1 text-sm text-[#4B5A53]">{t.intro}</p>

        {manager && (
          <section aria-labelledby="for-managers" className="mb-6">
            <h2 id="for-managers" className="mb-3 text-lg font-bold">{t.managers}</h2>
            <div className="how-grid grid gap-3 md:grid-cols-2">{MANAGER_CARDS.map((id, i) => card(id, i, true))}</div>
          </section>
        )}
        <section aria-labelledby="for-workers">
          <h2 id="for-workers" className="text-lg font-bold">{t.workers}</h2>
          {manager && <p className="mb-3 text-sm text-[#4B5A53]">{t.workersNote}</p>}
          <div className={`how-grid grid gap-3 md:grid-cols-2 ${manager ? '' : 'mt-3'}`}>{WORKER_CARDS.map((id, i) => card(id, i, !manager))}</div>
        </section>
      </main>
    </>
  );
}

