// Builds the month-end files. The PDFs are in Lithuanian (for the accountant and Sodra); the Excel has hours by type,
// never money. Nothing here touches the database: data in → file bytes out.
import { PDFDocument, rgb, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import ExcelJS from 'exceljs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SickDay, TimesheetRow, Totals } from './timesheet';

import type { Act } from './acts';
export type DocMeta = { company: string; branchName: string; letter: string; month: string; closedAt: string; closedBy: string };
export type LendingLine = { day: string; code: string; name: string; zone: string; hours: number; rate: number; from: string; to: string;
  shiftId?: string; start?: string; end?: string };   // the shift itself and its times, for the hours act
export type SickLine = SickDay & { due: string };
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const MONTHS_LT = ['sausio', 'vasario', 'kovo', 'balandžio', 'gegužės', 'birželio', 'liepos', 'rugpjūčio', 'rugsėjo', 'spalio', 'lapkričio', 'gruodžio'];
// '2026-10' → '2026 m. spalio mėn.'
export const monthLt = (month: string) => `${month.slice(0, 4)} m. ${MONTHS_LT[Number(month.slice(5, 7)) - 1]} mėn.`;
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));   // 7,5 as written in Lithuania
const blank = (n: number) => (n === 0 ? '' : num(n));

// DejaVu Sans has every Lithuanian letter (ą č ę ė į š ų ū ž); the PDF standard fonts do not.
// The font files come with the npm package dejavu-fonts-ttf. The website may be started from the project folder or its parent.
function fontFile(name: string) {
  const dir = 'node_modules/dejavu-fonts-ttf/ttf';
  const base = [process.cwd(), join(process.cwd(), 'shiftlex')].find((d) => existsSync(join(d, dir, name)));
  if (!base) throw new Error(`Font ${name} not found (run npm install)`);
  return readFileSync(join(base, dir, name));
}

type Table = { head: string[]; rows: string[][]; widths: number[]; right?: number[]; boldLast?: boolean };
// `closing` = lines written under the table as they are (the confirmations of an act), in place of signature lines
export type Doc = { title: string; subtitle: string; intro: string[]; table: Table; empty?: string; signatures: string[]; closing?: string[]; footer: string; landscape?: boolean };

// One simple page layout for every PDF: title, a few lines, one table, signature lines, footer.
export async function pdf(doc: Doc): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.registerFontkit(fontkit);
  const regular = await out.embedFont(fontFile('DejaVuSans.ttf'), { subset: true });
  const bold = await out.embedFont(fontFile('DejaVuSans-Bold.ttf'), { subset: true });
  const [w, h] = doc.landscape ? [841.89, 595.28] : [595.28, 841.89];   // A4 in points
  const margin = 40, rowH = 17, ink = rgb(0.08, 0.13, 0.11), grey = rgb(0.42, 0.47, 0.45);
  const { widths, right } = doc.table;
  const tableWidth = widths.reduce((a, b) => a + b, 0);
  let page = out.addPage([w, h]);
  let y = h - margin;                                                     // top of the next line
  const write = (s: string, x: number, size: number, font: PDFFont = regular, color = ink) => page.drawText(s, { x, y: y - size, size, font, color });
  const fit = (s: string, width: number, font: PDFFont, size: number) => {  // cut text that is too long for its column
    while (s.length > 1 && font.widthOfTextAtSize(s, size) > width) s = s.slice(0, -2) + '…';
    return s;
  };
  const wrap = (s: string, width: number) => {                              // column headings may take two or three lines
    const lines: string[] = [];
    for (const word of s.split(' ')) {
      const last = lines[lines.length - 1];
      if (last !== undefined && bold.widthOfTextAtSize(`${last} ${word}`, 8) <= width) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    return lines;
  };
  // x of a cell's text: numbers are right-aligned
  const at = (i: number, x: number, text: string, font: PDFFont, size: number) => (right?.includes(i) ? x + widths[i] - 4 - font.widthOfTextAtSize(text, size) : x + 4);
  const heading = () => {
    const cells = doc.table.head.map((c, i) => wrap(c, widths[i] - 8));
    const height = Math.max(...cells.map((c) => c.length)) * 10 + 8;
    page.drawRectangle({ x: margin, y: y - height, width: tableWidth, height, color: rgb(0.93, 0.95, 0.94) });
    let x = margin;
    cells.forEach((lines, i) => {
      lines.forEach((text, k) => page.drawText(text, { x: at(i, x, text, bold, 8), y: y - 12 - k * 10, size: 8, font: bold, color: ink }));
      x += widths[i];
    });
    y -= height;
  };
  const row = (cells: string[], font: PDFFont) => {
    if (y - rowH < margin + 30) { page = out.addPage([w, h]); y = h - margin; heading(); }   // new page: repeat the headings
    let x = margin;
    cells.forEach((cell, i) => {
      const text = fit(cell, widths[i] - 8, font, 8.5);
      page.drawText(text, { x: at(i, x, text, font, 8.5), y: y - 12, size: 8.5, font, color: ink });
      x += widths[i];
    });
    y -= rowH;
    page.drawLine({ start: { x: margin, y }, end: { x: margin + tableWidth, y }, thickness: 0.4, color: rgb(0.86, 0.89, 0.87) });
  };

  write(doc.title, margin, 14, bold); y -= 20;
  write(doc.subtitle, margin, 10); y -= 16;
  for (const line of doc.intro) { write(line, margin, 8.5, regular, grey); y -= 12; }
  y -= 8;
  heading();
  doc.table.rows.forEach((cells, i) => row(cells, doc.table.boldLast && i === doc.table.rows.length - 1 ? bold : regular));
  if (doc.table.rows.length === 0 && doc.empty) { y -= 6; write(doc.empty, margin + 4, 8.5, regular, grey); y -= 14; }
  y -= 26;
  for (const s of doc.signatures) { write(`${s}: ____________________________   (vardas, pavardė, parašas)`, margin, 9); y -= 26; }
  for (const line of doc.closing ?? []) {
    if (y - 16 < margin + 30) { page = out.addPage([w, h]); y = h - margin; }
    write(line, margin, 9, line.endsWith(':') ? bold : regular); y -= 16;
  }
  out.getPages().forEach((p, i, all) => p.drawText(`${doc.footer} · ${i + 1} / ${all.length}`, { x: margin, y: 24, size: 7.5, font: regular, color: grey }));
  return out.save();
}
const footer = (m: DocMeta) => `Uždaryta ${m.closedAt} · ${m.closedBy} · sugeneravo ShiftLex`;
const head = (m: DocMeta) => `${m.company} · ${m.branchName} · ${monthLt(m.month)}`;

// Darbo laiko apskaitos žiniaraštis: the timesheet, one line per worker.
export function timesheetPdf(m: DocMeta, rows: TimesheetRow[], sum: Totals) {
  const line = (r: TimesheetRow) => [r.worker.code, r.worker.full_name, r.worker.station ?? '', blank(r.normal), blank(r.double), blank(r.night),
    r.lent ? `${num(r.lent)} (${r.lentTo.join(', ')})` : '', blank(r.sickEmployer), blank(r.sickSodra), blank(r.leave), num(r.total)];
  return pdf({
    landscape: true,
    title: 'DARBO LAIKO APSKAITOS ŽINIARAŠTIS',
    subtitle: head(m),
    intro: ['Valandos pagal rūšis. Sumos eurais nenurodomos – jas apskaičiuoja buhalterija.',
      '2× – darbas švenčių ar poilsio dieną (DK 144 str.); nakties – iš jų valandos 22–06 val. (≥ 1,5×); paskolinta – valandos, dirbtos kitos įmonės padalinyje.'],
    table: {
      head: ['Kodas', 'Darbuotojas', 'Darbo vieta', 'Val. 1×', 'Val. 2×', 'Iš jų nakties', 'Paskolinta val.', 'Liga (darbd.) d.', 'Liga (Sodra) d.', 'Atostogos d.', 'Iš viso val.'],
      widths: [45, 130, 95, 50, 50, 62, 78, 72, 68, 56, 54], right: [3, 4, 5, 6, 7, 8, 9, 10], boldLast: true,
      rows: [...rows.map(line), ['', 'Iš viso', '', num(sum.normal), num(sum.double), num(sum.night), num(sum.lent), num(sum.sickEmployer), num(sum.sickSodra), num(sum.leave), num(sum.total)]],
    },
    signatures: ['Padalinio vadovas', 'Buhalteris'],
    footer: footer(m),
  });
}

// The list of sick-leave notices to Sodra for the month.
// VERIFY: the exact official name and content of form NP-SD2; here it is the list of sick days with the deadline.
export function npSd2Pdf(m: DocMeta, sick: SickLine[]) {
  return pdf({
    title: 'NP-SD2 PRANEŠIMŲ SĄRAŠAS',
    subtitle: head(m),
    intro: ['Nedarbingumo dienos per mėnesį ir terminas pranešimui „Sodrai“ pateikti: pasibaigus nedarbingumui, iki mėnesio 15 arba paskutinės dienos (jei tai ne darbo diena – kitą darbo dieną).',
      'Pirmas 2 nedarbingumo dienas, sutampančias su darbo grafiku, apmoka darbdavys, nuo 3 dienos – „Sodra“.'],
    table: {
      head: ['Kodas', 'Darbuotojas', 'Nedarbingumo diena', 'Apmoka', 'Pateikti iki'], widths: [55, 170, 110, 90, 90],
      rows: sick.map((d) => [d.worker.code, d.worker.full_name, d.day, d.payer === 'employer' ? 'Darbdavys' : 'Sodra', d.due]),
    },
    empty: 'Šį mėnesį nedarbingumo atvejų nebuvo.',
    signatures: ['Padalinio vadovas'],
    footer: footer(m),
  });
}

// The hours hand-over act between two companies for the hours worked by lent staff: hours only, no money.
// One act per pair "lent → received" and month, numbered B-C-2026-10. Every lent shift of the month is one line, with
// the time the worker accepted it in ShiftLex; then the totals, and what each of the two managers confirmed and when.
// The text is Lithuanian (it goes to the accountant). VERIFY: the legal form of lending staff between companies is
// outside this thesis; the act only records the hours. VERIFY: the article named as the ground for double pay.
export function lendingActPdf(a: Act) {
  const waits = (letter: string) => `laukiama ${letter} padalinio vadovo patvirtinimo`;
  const state = a.fromConfirmed && a.toConfirmed ? 'patvirtino abi šalys'
    : a.fromConfirmed ? waits(a.to.letter) : a.toConfirmed ? waits(a.from.letter) : `${waits(a.from.letter)} ir ${waits(a.to.letter)}`;
  const side = (c: Act['fromConfirmed'], letter: string) => (c ? `patvirtino ${c.by}, ${c.at}` : waits(letter));
  return pdf({
    title: 'SUTEIKTŲ DARBO VALANDŲ PERDAVIMO AKTAS',
    subtitle: `Nr. ${a.number} · ${monthLt(a.month)}`,
    intro: [`Darbuotojus suteikė: ${a.from.company} (${a.from.name})`, `Darbuotojus priėmė: ${a.to.company} (${a.to.name})`,
      'Aktas patvirtina kitos įmonės padalinyje dirbtas valandas. Sumos eurais nenurodomos.', `Būsena: ${state}.`],
    landscape: true,
    table: {
      head: ['Data', 'Darbuotojas', 'Kodas', 'Zona', 'Nuo', 'Iki', 'Valandos', 'Tarifas', 'Pagrindas', 'Priimta sistemoje'],
      widths: [70, 160, 52, 52, 46, 46, 60, 52, 100, 124], right: [6, 7], boldLast: true,
      rows: [...a.lines.map((l) => [l.day, l.name, l.code, l.zone, l.start, l.end, num(l.hours), `${num(l.rate)}×`, l.rate >= 2 ? 'DK 144 str.' : '–', l.accepted ?? '–']),
        ['', 'Iš viso', '', '', '', '', num(a.hours), '', '', '']],
    },
    empty: 'Šį mėnesį suteiktų valandų nebuvo.',
    signatures: [],
    closing: ['Patvirtinimai:', `Suteikė (${a.from.letter} padalinio vadovas): ${side(a.fromConfirmed, a.from.letter)}`,
      `Priėmė (${a.to.letter} padalinio vadovas): ${side(a.toConfirmed, a.to.letter)}`,
      'Patvirtinimai užfiksuoti sistemoje ShiftLex, kiekvienam vadovui prisijungus savo vardu.'],
    footer: `Aktas sudarytas ${a.created} · sugeneravo ShiftLex`,
  });
}

// The Excel workbook for payroll: hours by type per worker, the NP-SD2 list and the lent hours. Never money.
export async function payrollXlsx(m: DocMeta, rows: TimesheetRow[], sick: SickLine[], lending: LendingLine[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ShiftLex'; wb.title = `${m.company} ${m.month}`;
  const sheet = (name: string, columns: [string, number][]) => {
    const ws = wb.addWorksheet(name);
    ws.columns = columns.map(([header, width]) => ({ header, width }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    return ws;
  };

  const hoursSheet = sheet('Valandos', [['Kodas', 9], ['Darbuotojas', 22], ['Darbo vieta', 18], ['Val. 1×', 9], ['Val. 2×', 9], ['Iš jų nakties val. (22–06)', 22],
    ['Paskolinta val.', 14], ['Paskolinta kam', 14], ['Liga – darbdavio d.', 18], ['Liga – Sodros d.', 16], ['Atostogų d.', 12], ['Iš viso val.', 12], ['Vid. val./sav.', 13],
    ['Neapmokėtos val. (išėjo anksčiau / atėjo vėliau)', 20], ['Iš atostogų val.', 15], ['Atidirbti val.', 13]]);
  for (const r of rows) hoursSheet.addRow([r.worker.code, r.worker.full_name, r.worker.station ?? '', r.normal, r.double, r.night, r.lent, r.lentTo.join(', '), r.sickEmployer, r.sickSodra, r.leave, r.total, r.avgWeek, r.unpaid, r.holiday, r.owed]);
  if (rows.length) {   // totals as real Excel formulas, so the accountant can check them
    const last = rows.length + 1, sumOf = (col: string, key: keyof TimesheetRow) => ({ formula: `SUM(${col}2:${col}${last})`, result: rows.reduce((n, r) => n + (r[key] as number), 0) });
    const total = hoursSheet.addRow(['', 'Iš viso', '', sumOf('D', 'normal'), sumOf('E', 'double'), sumOf('F', 'night'), sumOf('G', 'lent'), '', sumOf('I', 'sickEmployer'), sumOf('J', 'sickSodra'), sumOf('K', 'leave'), sumOf('L', 'total'), '', sumOf('N', 'unpaid'), sumOf('O', 'holiday'), sumOf('P', 'owed')]);
    total.font = { bold: true };
  }

  const sickSheet = sheet('NP-SD2', [['Kodas', 9], ['Darbuotojas', 22], ['Nedarbingumo diena', 20], ['Apmoka', 12], ['Pateikti iki', 14]]);
  for (const d of sick) sickSheet.addRow([d.worker.code, d.worker.full_name, d.day, d.payer === 'employer' ? 'Darbdavys' : 'Sodra', d.due]);

  const lentSheet = sheet('Paskolintos valandos', [['Data', 12], ['Kodas', 9], ['Darbuotojas', 22], ['Iš padalinio', 13], ['Į padalinį', 12], ['Zona', 9], ['Valandos', 10], ['Tarifas', 9]]);
  for (const l of lending) lentSheet.addRow([l.day, l.code, l.name, l.from, l.to, l.zone, l.hours, l.rate]);

  const info = sheet('Info', [['', 22], ['', 44]]);
  info.spliceRows(1, 1);
  [['Įmonė', m.company], ['Padalinys', `${m.branchName} (${m.letter})`], ['Mėnuo', monthLt(m.month)], ['Uždaryta', m.closedAt], ['Uždarė', m.closedBy],
    ['Pastaba', 'Tik valandos pagal rūšis – sumos eurais nenurodomos.']].forEach((r) => info.addRow(r));

  return new Uint8Array(await wb.xlsx.writeBuffer());
}
