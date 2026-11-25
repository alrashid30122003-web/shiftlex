export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { PrintSheet } from '@/components/PrintSheet';
import { getClock } from '@/lib/clock';
import { loadRecords } from '@/lib/records';
import { texts } from '@/lib/worker-texts';

// "My records" as a sheet of paper, in the worker's language, with "Print / save PDF" (the browser's print window).
export default async function RecordsPrint() {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const { rec, me, at } = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    return {
      rec: await loadRecords(q, s.workerId!, today),
      me: (await q<{ full_name: string; code: string }>('select full_name, code from v_workers where id = $1', [s.workerId]))[0],
      at: (await q<{ t: string }>("select to_char(app_now() at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as t"))[0].t,
    };
  });
  const none = <tr><td colSpan={2}>{t.rNone}</td></tr>;
  return (
    <PrintSheet back={{ href: '/papers#records', label: t.papersTitle }} hint={t.printHint} button={t.printRecords}>
      <h1>{t.recordsTitle.toUpperCase()}</h1>
      <p className="sub">{t.recordsFor(me?.full_name ?? '', me?.code ?? '', at)}</p>
      <table><thead><tr><th>{t.rMonths}</th><th /></tr></thead>
        <tbody>{rec.months.map((m) => <tr key={m.month}><td colSpan={2}>{t.monthLine(`${t.month(m.month)} ${m.month.slice(0, 4)}`, m.hours, m.double)}</td></tr>)}{rec.months.length === 0 && none}</tbody></table>
      <table><thead><tr><th>{t.rOffers}</th><th /></tr></thead>
        <tbody>{rec.offers.map((o, k) => <tr key={k}><td colSpan={2}>{t.rOffer(t.day(o.day), `${o.start}–${o.end}`, t.pay(o.rate))}</td></tr>)}{rec.offers.length === 0 && none}</tbody></table>
      <table><thead><tr><th>{t.rSwaps}</th><th /></tr></thead>
        <tbody>{rec.swaps.map((x, k) => <tr key={k}><td colSpan={2}>{t.rSwap(t.day(x.gave), t.day(x.took), x.other)}</td></tr>)}{rec.swaps.length === 0 && none}</tbody></table>
      <table><thead><tr><th>{t.rLent}</th><th /></tr></thead>
        <tbody>{rec.lent.map((x, k) => <tr key={k}><td colSpan={2}>{t.rLentLine(t.day(x.day), x.restaurant ?? x.zone, `${t.hours(x.hours)} · ${t.pay(x.rate)}`)}</td></tr>)}{rec.lent.length === 0 && none}</tbody></table>
      <p className="foot">ShiftLex · {at}</p>
    </PrintSheet>
  );
}
