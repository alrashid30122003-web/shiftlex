// A worker's papers: the contract with its facts, and the checklist of what a worker in a kitchen must have:
//   contract · health check (electronic E048: the manager enters "done on" and "next by") · hygiene certificate
//   (photo + last day) · first-aid certificate (photo + last day) · safety briefing (the manager enters the date) ·
//   residence permit (only non-EU workers; photo + last day).
// Each item is ✔ valid, ⚠ runs out within 60 days, or ✘ missing / ran out; the ones needing action come first.
// The database decides who may read and add what (worker_files, worker_checks, add_worker_file, set_worker_check);
// this file only gathers and sorts what the pages show.
import type { Query } from './db';
import { patternReport, type Pattern } from './rotation';
import { addDays } from './dates';
import { daysUntil } from './worker';

// the papers a worker adds herself, as a photo with its last day (the manager may add them too)
export const PAPER_KINDS = ['hygiene', 'first_aid', 'permit'] as const;
export const CHECK_KINDS = ['health', 'safety'] as const;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
export const SOON_DAYS = 60;   // "⚠ expires in N days" from 60 days before, as the reminders

export type ContractFile = { id: string; filename: string | null; uploaded_at: Date; read_at: Date | null };
export type PaperLine = { kind: string; file_id: string | null; expires: string | null; has_file: boolean; days: number | null };

export type ItemKind = 'contract' | 'health' | 'hygiene' | 'first_aid' | 'safety' | 'permit';
export type Status = 'missing' | 'expired' | 'soon' | 'valid';
export type Item = {
  kind: ItemKind;
  status: Status;
  days: number | null;          // days until the date (negative: ran out)
  date: string | null;          // last day / next by / fixed-term contract end
  done: string | null;          // health check or safety briefing: the day it was done
  file_id: string | null; has_file: boolean;
  by: 'worker' | 'manager';     // who adds it: the worker (a photo) or the manager
  remindOn: string | null;      // the next reminder: 60 days before, else 30 days before, if still to come
};

// The next reminder for a date: 60 days before it, or 30 days before when that one has passed already.
export function remindOn(date: string | null, today: string): string | null {
  if (!date) return null;
  for (const before of [SOON_DAYS, 30]) { const d = addDays(date, -before); if (d >= today) return d; }
  return null;
}

// One item from its date (or none). A contract without a last day is valid as soon as the file is there.
export function itemFor(kind: ItemKind, by: Item['by'], x: { date: string | null; done?: string | null; file_id?: string | null; has_file?: boolean; present?: boolean }, today: string): Item {
  const days = daysUntil(x.date, today);
  const status: Status = x.present === false || (x.present === undefined && x.date === null) ? 'missing'
    : days === null ? 'valid' : days < 0 ? 'expired' : days <= SOON_DAYS ? 'soon' : 'valid';
  return { kind, status, days, date: x.date, done: x.done ?? null, file_id: x.file_id ?? null, has_file: x.has_file ?? false, by,
    remindOn: status === 'missing' || status === 'expired' ? null : remindOn(x.date, today) };
}

// Needing action first: missing and ran out, then running out soonest, then valid (in the order of the checklist).
const ORDER: ItemKind[] = ['contract', 'health', 'hygiene', 'first_aid', 'safety', 'permit'];
const WEIGHT: Record<Status, number> = { missing: 0, expired: 0, soon: 1, valid: 2 };
export const sortItems = (items: Item[]) =>
  [...items].sort((a, b) => WEIGHT[a.status] - WEIGHT[b.status] || (a.status === 'soon' ? (a.days ?? 0) - (b.days ?? 0) : 0) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

// The checklist of one worker (contract, health check, hygiene, first aid, safety briefing, residence permit) from
// what the database holds. Shared by the staff list and the worker's own Documents page, so both say the same.
export function checklist(w: { citizenship: string; contract_type: 'permanent' | 'fixed'; contract_until: string | null }, contractId: string | null,
  dates: { kind: string; file_id: string | null; expires: string | null; has_file: boolean }[], checks: { kind: string; done_on: string | null; next_by: string }[], today: string): Item[] {
  const needsPermit = w.citizenship !== 'EU' || dates.some((d) => d.kind === 'permit');
  return sortItems([
    itemFor('contract', 'manager', { date: w.contract_type === 'fixed' ? w.contract_until : null, file_id: contractId, has_file: contractId !== null, present: contractId !== null }, today),
    ...CHECK_KINDS.map((k) => { const c = checks.find((x) => x.kind === k); return itemFor(k, 'manager', { date: c?.next_by ?? null, done: c?.done_on ?? null }, today); }),
    ...PAPER_KINDS.filter((k) => k !== 'permit' || needsPermit).map((k) => {
      const d = dates.find((x) => x.kind === k);
      return itemFor(k as ItemKind, 'worker', { date: d?.expires ?? null, file_id: d?.file_id ?? null, has_file: d?.has_file ?? false }, today);
    }),
  ]);
}

export async function loadPapers(q: Query, workerId: string, today: string) {
  const [w] = await q<{ full_name: string; code: string; branch: string; station: string | null; pattern: string | null; pattern_id: string | null; job: string;
                       started: string | null; contract_type: 'permanent' | 'fixed'; contract_until: string | null; citizenship: string; leave_days: number; break_rule: never }>(
    `select v.full_name, v.code, v.branch, v.station, v.pattern, v.pattern_id, w.job, w.started::text as started, w.contract_type, w.contract_until::text as contract_until,
            w.citizenship, w.leave_days::float as leave_days, b.break_rule
     from workers w join v_workers v on v.id = w.id join branches b on b.id = w.branch_id where w.id = $1`, [workerId]);
  if (!w) return null;
  const certificates = await q<{ id: string; filename: string | null; uploaded_at: Date }>(
    "select id, filename, uploaded_at from worker_files where worker_id = $1 and kind = 'work_certificate' order by uploaded_at desc", [workerId]);
  const contracts = await q<ContractFile>("select id, filename, uploaded_at, read_at from worker_files where worker_id = $1 and kind = 'contract' order by uploaded_at desc, id", [workerId]);
  const dates = await q<{ kind: string; file_id: string | null; expires: string | null; has_file: boolean }>(
    'select kind, file_id, expires::text as expires, has_file from v_paper_dates where worker_id = $1', [workerId]);
  const checks = await q<{ kind: string; done_on: string | null; next_by: string }>(
    `select distinct on (kind) kind, done_on::text as done_on, next_by::text as next_by from worker_checks where worker_id = $1 order by kind, entered_at desc, id`, [workerId]);
  // the residence permit is asked only from people who need one (or who already have a date for it)
  const needsPermit = w.citizenship !== 'EU' || dates.some((d) => d.kind === 'permit');
  const kinds = PAPER_KINDS.filter((k) => k !== 'permit' || needsPermit);
  const papers: PaperLine[] = kinds.map((kind) => {
    const d = dates.find((x) => x.kind === kind);
    return { kind, file_id: d?.file_id ?? null, expires: d?.expires ?? null, has_file: d?.has_file ?? false, days: daysUntil(d?.expires ?? null, today) };
  });
  const items = checklist(w, contracts[0]?.id ?? null, dates, checks, today);
  // "average 42 h": what the worker's own pattern gives per week (null when the pattern cannot be read or is not set)
  let average: number | null = null;
  if (w.pattern_id) {
    const [p] = await q<Pattern>('select id, name, weeks, days, anchor::text as anchor from patterns where id = $1', [w.pattern_id]);
    if (p) average = patternReport(p, w.break_rule).average;
  }
  return { worker: w, contracts, papers, items, average, certificates };
}

// Run by the timer (real date) and by the demo clock buttons: Inbox messages 60 and 30 days before a date.
export async function paperReminders(q: Query): Promise<string[]> {
  const [{ n }] = await q<{ n: number }>('select send_paper_reminders() as n');
  return n ? [`${n} reminder${n === 1 ? '' : 's'} about papers that run out soon`] : [];
}
