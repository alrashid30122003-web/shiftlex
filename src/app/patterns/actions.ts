'use server';
// Buttons on the Patterns page. They run on the server as the logged-in manager; row-level security decides
// which branch's patterns they may change (the examples in the library can only be copied).
import { redirect } from 'next/navigation';
import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query } from '@/lib/db';
import { mondayOf } from '@/lib/dates';
import { BREAK_RULES, type PatternDay } from '@/lib/rotation';

async function onBranch(form: FormData, work: (q: Query, branchId: string) => Promise<string>) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  let msg: string;
  try {
    msg = await asUser(s.userId, async (q) => {
      const [b] = await q('select id from branches where letter = $1', [letter]);
      return work(q, b.id);
    });
  } catch (e) {
    msg = `Not saved: ${(e as Error).message}`;
  }
  redirect(`/patterns?branch=${letter}&msg=${encodeURIComponent(msg)}`);
}
const time = (v: FormDataEntryValue | null) => (/^\d{2}:\d{2}$/.test(String(v ?? '')) ? String(v) : '');

// Create or change a pattern. Each day: both times = a shift, both empty = rest.
export async function savePattern(form: FormData) {
  await onBranch(form, async (q, branchId) => {
    const name = String(form.get('name') ?? '').trim();
    const weeks = Number(form.get('weeks'));
    if (!name) return 'Please give the pattern a name.';
    if (!(weeks >= 1 && weeks <= 6)) return 'A pattern is 1 to 6 weeks long.';
    const days: PatternDay[] = [];
    for (let i = 0; i < weeks * 7; i++) {
      const start = time(form.get(`s${i}`)), end = time(form.get(`e${i}`));
      if (!start && !end) { days.push(null); continue; }
      if (!start || !end) return `Week ${Math.floor(i / 7) + 1}, day ${(i % 7) + 1}: give both a start and an end time, or leave both empty for a rest day.`;
      days.push({ start, end });
    }
    if (days.every((d) => d === null)) return 'The pattern has no working day.';
    const anchor = mondayOf(String(form.get('anchor') || '2026-11-02'));
    const id = String(form.get('id') ?? '');
    if (id) {
      const [using] = await q("select count(*)::int as n from workers where pattern_id = $1 and status <> 'archived'", [id]);
      const [old] = await q('select weeks from patterns where id = $1', [id]);
      if (old && weeks < old.weeks) await q('update workers set pattern_week = 1 where pattern_id = $1 and pattern_week > $2', [id, weeks]);
      await q('update patterns set name = $1, weeks = $2, days = $3::jsonb, anchor = $4 where id = $5 and branch_id = $6',
        [name, weeks, JSON.stringify(days), anchor, id, branchId]);
      return `Pattern “${name}” saved. ${using.n} worker(s) follow it — weeks generated from now on use the new days; existing shifts stay as they are.`;
    }
    await q('insert into patterns (branch_id, name, weeks, days, anchor) values ($1, $2, $3, $4::jsonb, $5)', [branchId, name, weeks, JSON.stringify(days), anchor]);
    return `Pattern “${name}” created. Give it to workers on the Staff page.`;
  });
}

// Copy an example from the library into this branch (week 1 starts on the Monday chosen on the page).
export async function copyTemplate(templateId: string, form: FormData) {
  await onBranch(form, async (q, branchId) => {
    const [t] = await q('select name, weeks, days, anchor from patterns where id = $1 and branch_id is null', [templateId]);
    if (!t) return 'Example not found.';
    const name = t.name.replace(' (example)', '');
    await q('insert into patterns (branch_id, name, weeks, days, anchor) values ($1, $2, $3, $4::jsonb, $5)', [branchId, name, t.weeks, JSON.stringify(t.days), t.anchor]);
    return `“${name}” copied to this branch. Change its times if needed, then give it to workers on the Staff page.`;
  });
}

// Stop offering a pattern (it is kept; nobody deletes). Only when nobody follows it any more.
export async function archivePattern(id: string, form: FormData) {
  await onBranch(form, async (q) => {
    const [using] = await q("select count(*)::int as n from workers where pattern_id = $1 and status <> 'archived'", [id]);
    if (using.n > 0) return `${using.n} worker(s) still follow this pattern. Give them another one first (Staff page).`;
    await q('update patterns set archived = true where id = $1', [id]);
    return 'Pattern archived.';
  });
}

// Branch settings: unpaid breaks and whether the restaurant is closed on public holidays.
export async function saveBranchSettings(form: FormData) {
  await onBranch(form, async (q, branchId) => {
    const choice = BREAK_RULES[String(form.get('breaks'))] ?? BREAK_RULES.none;
    await q('update branches set break_rule = $1::jsonb, closed_on_holidays = $2 where id = $3',
      [choice.rule ? JSON.stringify(choice.rule) : null, form.get('closed') === 'on', branchId]);
    return 'Settings saved. They apply to shifts generated or added from now on.';
  });
}
