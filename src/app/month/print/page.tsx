export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { isMonth, loadMonth } from '@/lib/month';
import { monthLt } from '@/lib/documents';
import type { TimesheetRow, Totals } from '@/lib/timesheet';
import { PrintSheet } from '@/components/PrintSheet';

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));   // 7,5 as written in Lithuania
const blank = (n: number) => (n === 0 ? '' : num(n));

// The month-end timesheet laid out for paper (A4 landscape), with the button "Print / save as PDF".
// The same columns as the stored PDF (timesheetPdf in src/lib/documents.ts), in Lithuanian. A closed month shows the
// hours exactly as they were closed; an open month shows the hours as they stand now and says that it is a draft.
export default async function TimesheetPrintPage({ searchParams }: { searchParams: Promise<{ branch?: string; month?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const m = isMonth(params.month) ? await asUser(s.userId, (q) => loadMonth(q, letter, params.month!)) : null;
  if (!m) return <p className="p-8">Month not found.</p>;
  // closed: what was stored at closing; open: what the page shows now
  const closed = m.closed ? (m.closed.totals as { closedBy: string; rows: TimesheetRow[]; sum: Totals }) : null;
  const rows = closed?.rows ?? m.rows, sum = closed?.sum ?? m.sum;
  const closedAt = m.closed ? new Date(m.closed.closed_at).toLocaleString('lt-LT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Vilnius' }) : null;

  return (
    <PrintSheet landscape back={{ href: `/month?branch=${letter}&month=${m.month}`, label: s.lang === 'lt' ? 'Atgal į mėnesio pabaigą' : 'Back to Month end' }} {...(s.lang === 'lt' ? { hint: 'Spausdinimo lange pasirinkite „Išsaugoti kaip PDF“. Popierius A4, gulsčias.', button: 'Spausdinti / išsaugoti PDF' } : {})}>
      <h1>DARBO LAIKO APSKAITOS ŽINIARAŠTIS</h1>
      <p className="sub">{m.branch.company} · {m.branch.name} · {monthLt(m.month)}</p>
      <p>Valandos pagal rūšis. Sumos eurais nenurodomos – jas apskaičiuoja buhalterija.</p>
      <p>2× – darbas švenčių ar poilsio dieną (DK 144 str.); nakties – iš jų valandos 22–06 val. (≥ 1,5×); paskolinta – valandos, dirbtos kitos įmonės padalinyje.</p>
      {!closed && <p><b>Juodraštis: mėnuo dar neuždarytas, valandos gali keistis.</b></p>}
      <table>
        <thead>
          <tr>
            <th>Kodas</th><th>Darbuotojas</th><th>Darbo vieta</th><th className="num">Val. 1×</th><th className="num">Val. 2×</th><th className="num">Iš jų nakties</th>
            <th className="num">Paskolinta val.</th><th className="num">Liga (darbd.) d.</th><th className="num">Liga (Sodra) d.</th><th className="num">Atostogos d.</th><th className="num">Iš viso val.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.worker.id}>
              <td className="nowrap">{r.worker.code}</td><td>{r.worker.full_name}</td><td>{r.worker.station ?? ''}</td>
              <td className="num">{blank(r.normal)}</td><td className="num">{blank(r.double)}</td><td className="num">{blank(r.night)}</td>
              <td className="num">{r.lent ? `${num(r.lent)} (${r.lentTo.join(', ')})` : ''}</td>
              <td className="num">{blank(r.sickEmployer)}</td><td className="num">{blank(r.sickSodra)}</td><td className="num">{blank(r.leave)}</td><td className="num">{num(r.total)}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={11}>Šį mėnesį valandų nėra.</td></tr>}
          <tr className="total">
            <td /><td>Iš viso</td><td /><td className="num">{num(sum.normal)}</td><td className="num">{num(sum.double)}</td><td className="num">{num(sum.night)}</td>
            <td className="num">{num(sum.lent)}</td><td className="num">{num(sum.sickEmployer)}</td><td className="num">{num(sum.sickSodra)}</td><td className="num">{num(sum.leave)}</td><td className="num">{num(sum.total)}</td>
          </tr>
        </tbody>
      </table>
      <div className="closing signs">
        <p>Padalinio vadovas: ______________________________<br />(vardas, pavardė, parašas)</p>
        <p>Buhalteris: ______________________________<br />(vardas, pavardė, parašas)</p>
      </div>
      <p className="foot">{closed ? `Uždaryta ${closedAt} · ${closed.closedBy} · sugeneravo ShiftLex` : 'Neuždaryta · sugeneravo ShiftLex'}</p>
    </PrintSheet>
  );
}
