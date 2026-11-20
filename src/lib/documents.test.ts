// The month-end files are really made: the PDFs are PDFs and the Excel opens with the right numbers. Run: npm test
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { lendingActPdf, monthLt, npSd2Pdf, payrollXlsx, timesheetPdf, type DocMeta } from './documents';
import { sickDays, timesheet, totals, type TsShift, type TsWorker } from './timesheet';

const meta: DocMeta = { company: 'UAB [Company B]', branchName: 'Branch B', letter: 'B', month: '2026-10', closedAt: '2026-10-31 18:00', closedBy: 'Roberta' };
const worker = (id: string, name: string): TsWorker => ({ id, code: id, full_name: name, station: 'Grill', status: 'active' });
const sh = (w: string, day: string, kind = 'planned', rate = 1, branch = 'B'): TsShift =>
  ({ id: `${w}-${day}`, worker_id: w, day, start_time: '10:00', end_time: '22:00', kind, rate, branch });
const workers = [worker('B-001', 'Jonas P.'), worker('B-002', 'Eglė S.'), worker('B-004', 'Paulius D.')];
const shifts = [sh('B-001', '2026-10-28'), sh('B-001', '2026-10-29', 'sick'), sh('B-002', '2026-10-29', 'cover', 2), sh('B-002', '2026-10-30'),
  sh('B-004', '2026-10-29', 'lent', 2, 'C'), sh('B-004', '2026-10-30')];
const rows = timesheet(workers, shifts, '2026-10', 'B');
const sick = sickDays(workers, shifts, '2026-10').map((d) => ({ ...d, due: '2026-11-05' }));
const lending = [{ day: '2026-10-29', code: 'B-004', name: 'Paulius D.', zone: 'C-FR', hours: 12, rate: 2, from: 'B', to: 'C' }];
const isPdf = (bytes: Uint8Array) => Buffer.from(bytes.slice(0, 5)).toString() === '%PDF-';

describe('month-end documents', () => {
  it('writes the month in Lithuanian', () => {
    expect(monthLt('2026-10')).toBe('2026 m. spalio mėn.');
  });

  it('the timesheet and the Sodra list are real PDF files', async () => {
    expect(isPdf(await timesheetPdf(meta, rows, totals(rows)))).toBe(true);
    expect(isPdf(await npSd2Pdf(meta, sick))).toBe(true);
    expect(isPdf(await npSd2Pdf(meta, []))).toBe(true);                       // a month with nobody sick
  });

  it('the hours act is a PDF at every stage: nobody has confirmed, one side, both sides, and with no lines', async () => {
    const act = {
      id: 'x', number: 'B-C-2026-10', month: '2026-10', hours: 10, created: '2026-10-31 18:00',
      from: { letter: 'B', name: 'Branch B', company: 'UAB [Company B]' }, to: { letter: 'C', name: 'Branch C', company: 'UAB [Company C]' },
      lines: [{ day: '2026-10-29', code: 'B-004', name: 'Paulius D.', zone: 'C-FR', start: '10:00', end: '22:00', hours: 10, rate: 2, accepted: '2026-10-28 08:00' }],
      fromConfirmed: null as null | { at: string; by: string }, toConfirmed: null as null | { at: string; by: string },
    };
    expect(isPdf(await lendingActPdf(act))).toBe(true);
    expect(isPdf(await lendingActPdf({ ...act, fromConfirmed: { at: '2026-10-31 18:05', by: 'Roberta' } }))).toBe(true);
    expect(isPdf(await lendingActPdf({ ...act, fromConfirmed: { at: '2026-10-31 18:05', by: 'Roberta' }, toConfirmed: { at: '2026-11-02 09:00', by: 'Povilas' } }))).toBe(true);
    expect(isPdf(await lendingActPdf({ ...act, lines: [], hours: 0 }))).toBe(true);
  });

  it('the Excel opens: hours by type per worker, totals, NP-SD2 and lent hours — and no money', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await payrollXlsx(meta, rows, sick, lending)) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Valandos', 'NP-SD2', 'Paskolintos valandos', 'Info']);

    const hours = wb.getWorksheet('Valandos')!;
    expect(hours.getRow(1).values).toContain('Val. 2×');
    expect((hours.getRow(3).values as unknown[]).slice(1, 6)).toEqual(['B-002', 'Eglė S.', 'Grill', 12, 12]);   // Eglė: 12 h at 1×, 12 h at 2×
    expect(hours.getRow(5).getCell(12).value).toMatchObject({ formula: 'SUM(L2:L4)', result: 60 });              // total hours: 12 + 24 + 24
    expect(wb.getWorksheet('NP-SD2')!.getRow(2).getCell(2).value).toBe('Jonas P.');
    expect(wb.getWorksheet('Paskolintos valandos')!.getRow(2).getCell(7).value).toBe(12);
    const everything = wb.worksheets.flatMap((s) => s.getSheetValues().flat()).join(' ');
    expect(everything).not.toMatch(/€|EUR|Eur\b/);
  });
});
