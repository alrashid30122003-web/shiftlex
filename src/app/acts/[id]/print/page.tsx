export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { loadActs, type Act } from '@/lib/acts';
import { monthLt } from '@/lib/documents';
import { PrintSheet } from '@/components/PrintSheet';

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));   // 7,5 as written in Lithuania

// The hours act laid out for paper, with the button "Print / save as PDF". The same content as the PDF from /acts/<id>
// (src/lib/documents.ts), in Lithuanian; the database decides who may open it (the two restaurants and the general manager).
export default async function ActPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireRole('manager', 'gm');
  const { id } = await params;
  const [act] = /^[0-9a-f-]{36}$/.test(id) ? await asUser(s.userId, (q) => loadActs(q, { id })) : [];
  if (!act) return <p className="p-8">Act not found.</p>;
  const waits = (letter: string) => `laukiama ${letter} padalinio vadovo patvirtinimo`;
  const state = act.fromConfirmed && act.toConfirmed ? 'patvirtino abi šalys'
    : act.fromConfirmed ? waits(act.to.letter) : act.toConfirmed ? waits(act.from.letter) : `${waits(act.from.letter)} ir ${waits(act.to.letter)}`;
  const side = (c: Act['fromConfirmed'], letter: string) => (c ? `patvirtino ${c.by}, ${c.at}` : waits(letter));
  // back to the month-end page of the restaurant this person works with (the general manager: the lending one)
  const letter = s.branchLetter ?? act.from.letter;

  // lying on its side, like the PDF: ten columns do not fit an upright A4 page
  return (
    <PrintSheet landscape back={{ href: `/month?branch=${letter}&month=${act.month}#acts`, label: s.lang === 'lt' ? 'Atgal į mėnesio pabaigą' : 'Back to Month end' }} {...(s.lang === 'lt' ? { hint: 'Spausdinimo lange pasirinkite „Išsaugoti kaip PDF“. Popierius A4, gulsčias.', button: 'Spausdinti / išsaugoti PDF' } : {})}>
      <h1>SUTEIKTŲ DARBO VALANDŲ PERDAVIMO AKTAS</h1>
      <p className="sub">Nr. {act.number} · {monthLt(act.month)}</p>
      <p>Darbuotojus suteikė: {act.from.company} ({act.from.name})</p>
      <p>Darbuotojus priėmė: {act.to.company} ({act.to.name})</p>
      <p>Aktas patvirtina kitos įmonės padalinyje dirbtas valandas. Sumos eurais nenurodomos.</p>
      <p>Būsena: {state}.</p>
      <table>
        <thead>
          <tr><th>Data</th><th>Darbuotojas</th><th>Kodas</th><th>Zona</th><th>Nuo</th><th>Iki</th><th className="num">Valandos</th><th className="num">Tarifas</th><th>Pagrindas</th><th>Priimta sistemoje</th></tr>
        </thead>
        <tbody>
          {act.lines.map((l, i) => (
            <tr key={i}>
              <td className="nowrap">{l.day}</td><td>{l.name}</td><td className="nowrap">{l.code}</td><td className="nowrap">{l.zone}</td><td>{l.start}</td><td>{l.end}</td>
              <td className="num">{num(l.hours)}</td><td className="num">{num(l.rate)}×</td><td className="nowrap">{l.rate >= 2 ? 'DK 144 str.' : '–'}</td><td className="nowrap">{l.accepted ?? '–'}</td>
            </tr>
          ))}
          {act.lines.length === 0 && <tr><td colSpan={10}>Šį mėnesį suteiktų valandų nebuvo.</td></tr>}
          <tr className="total"><td /><td>Iš viso</td><td /><td /><td /><td /><td className="num">{num(act.hours)}</td><td /><td /><td /></tr>
        </tbody>
      </table>
      <div className="closing">
        <h2>Patvirtinimai</h2>
        <p>Suteikė ({act.from.letter} padalinio vadovas): {side(act.fromConfirmed, act.from.letter)}</p>
        <p>Priėmė ({act.to.letter} padalinio vadovas): {side(act.toConfirmed, act.to.letter)}</p>
        <p>Patvirtinimai užfiksuoti sistemoje ShiftLex, kiekvienam vadovui prisijungus savo vardu.</p>
      </div>
      <p className="foot">Aktas sudarytas {act.created} · sugeneravo ShiftLex</p>
    </PrintSheet>
  );
}
