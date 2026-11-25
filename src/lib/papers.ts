// A worker's papers: the contract with its four facts, and the papers that have a last day (hygiene certificate,
// health certificate, residence permit). The database decides who may read and add what (worker_files,
// add_worker_file); this file only gathers what the pages show.
import type { Query } from './db';
import { patternReport, type Pattern } from './rotation';
import { daysUntil } from './worker';

export const PAPER_KINDS = ['hygiene', 'health', 'permit'] as const;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

export type ContractFile = { id: string; filename: string | null; uploaded_at: Date; read_at: Date | null };
export type PaperLine = { kind: string; file_id: string | null; expires: string | null; has_file: boolean; days: number | null };

export async function loadPapers(q: Query, workerId: string, today: string) {
  const [w] = await q<{ full_name: string; code: string; branch: string; station: string | null; pattern: string | null; pattern_id: string | null;
                       started: string | null; contract_type: 'permanent' | 'fixed'; contract_until: string | null; citizenship: string; leave_days: number; break_rule: never }>(
    `select v.full_name, v.code, v.branch, v.station, v.pattern, v.pattern_id, w.started::text as started, w.contract_type, w.contract_until::text as contract_until,
            w.citizenship, w.leave_days::float as leave_days, b.break_rule
     from workers w join v_workers v on v.id = w.id join branches b on b.id = w.branch_id where w.id = $1`, [workerId]);
  if (!w) return null;
  const certificates = await q<{ id: string; filename: string | null; uploaded_at: Date }>(
    "select id, filename, uploaded_at from worker_files where worker_id = $1 and kind = 'work_certificate' order by uploaded_at desc", [workerId]);
  const contracts = await q<ContractFile>("select id, filename, uploaded_at, read_at from worker_files where worker_id = $1 and kind = 'contract' order by uploaded_at desc, id", [workerId]);
  const dates = await q<{ kind: string; file_id: string | null; expires: string | null; has_file: boolean }>(
    'select kind, file_id, expires::text as expires, has_file from v_paper_dates where worker_id = $1', [workerId]);
  // the residence permit is asked only from people who need one (or who already have a date for it)
  const kinds = PAPER_KINDS.filter((k) => k !== 'permit' || w.citizenship !== 'EU' || dates.some((d) => d.kind === 'permit'));
  const papers: PaperLine[] = kinds.map((kind) => {
    const d = dates.find((x) => x.kind === kind);
    return { kind, file_id: d?.file_id ?? null, expires: d?.expires ?? null, has_file: d?.has_file ?? false, days: daysUntil(d?.expires ?? null, today) };
  });
  // "average 42 h": what the worker's own pattern gives per week (null when the pattern cannot be read or is not set)
  let average: number | null = null;
  if (w.pattern_id) {
    const [p] = await q<Pattern>('select id, name, weeks, days, anchor::text as anchor from patterns where id = $1', [w.pattern_id]);
    if (p) average = patternReport(p, w.break_rule).average;
  }
  return { worker: w, contracts, papers, average, certificates };
}

// Run by the timer (real date) and by the demo clock buttons: Inbox messages 60 and 30 days before a paper runs out.
export async function paperReminders(q: Query): Promise<string[]> {
  const [{ n }] = await q<{ n: number }>('select send_paper_reminders() as n');
  return n ? [`${n} reminder${n === 1 ? '' : 's'} about papers that run out soon`] : [];
}
