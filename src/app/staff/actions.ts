'use server';
// Buttons on the staff page. Nothing is ever deleted: a worker who leaves is archived.
import { redirect } from 'next/navigation';
import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query } from '@/lib/db';

// Shared by all buttons: find the branch, do the work in one transaction, come back with a message.
async function onBranch(form: FormData, work: (q: Query, branchId: string) => Promise<string>) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  let msg: string;
  try {
    msg = await asUser(s.userId, async (q) => {
      const [branch] = await q('select id from branches where letter = $1', [letter]);
      return work(q, branch.id);
    });
  } catch (e) {
    const err = e as { code?: string; message: string };
    msg = err.code === '23505' ? 'That code is already used in this branch.' : `Not saved: ${err.message}`;
  }
  redirect(`/staff?branch=${letter}&msg=${encodeURIComponent(msg)}`);
}
const text = (form: FormData, k: string) => String(form.get(k) ?? '').trim();

// New worker: the database gives the next code (B-019 …) itself. Each station has two slots; a taken slot is refused.
export async function addWorker(form: FormData) {
  await onBranch(form, async (q, branchId) => {
    const fullName = text(form, 'full_name');
    const stationId = text(form, 'station_id') || null;
    const slot = stationId ? Number(text(form, 'pair_slot')) : null;
    const citizenship = text(form, 'citizenship') === 'NONEU' ? 'NONEU' : 'EU';
    const permit = citizenship === 'NONEU' ? text(form, 'permit_expires') || null : null;
    if (!fullName) return 'Please enter the worker’s name.';
    if (citizenship === 'NONEU' && !permit) return 'A non-EU worker needs a residence permit expiry date (Directive 2009/52/EC Art. 4).';
    if (stationId) {
      const [taken] = await q("select full_name from workers where station_id = $1 and pair_slot = $2 and status = 'active'", [stationId, slot]);
      if (taken) return `That slot already belongs to ${taken.full_name} — choose the other slot, another station, or “no station (reserve)”.`;
    }
    const [w] = await q(
      `insert into workers (branch_id, full_name, station_id, pair_slot, phone, citizenship, permit_expires)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [branchId, fullName, stationId, slot, text(form, 'phone') || null, citizenship, permit]);
    const [v] = await q('select code from v_workers where id = $1', [w.id]);
    return `Added ${fullName} with code ${v.code}.`;
  });
}

// Archive: the worker keeps their code forever; their planned shifts from tomorrow on become open shifts.
export async function archiveWorker(form: FormData) {
  await onBranch(form, async (q) => {
    const [w] = await q('select id, code, full_name from v_workers where id = $1', [text(form, 'id')]);
    if (!w) return 'Worker not found.';
    await q("update workers set status = 'archived' where id = $1", [w.id]);
    const opened = await q(
      `update shifts set worker_id = null, note = $2
       where worker_id = $1 and kind = 'planned' and day > current_date returning id`, [w.id, `Open · ${w.code} archived`]);
    return `${w.full_name} (${w.code}) archived. ${opened.length} future shifts are now open.`;
  });
}

// Move a worker to another station / pair slot, or make them a reserve. Only weeks generated after this change
// follow the new place; shifts that already exist stay as they are (move them on the schedule if needed).
export async function changePlace(form: FormData) {
  await onBranch(form, async (q) => {
    const [w] = await q('select id, code, full_name from v_workers where id = $1', [text(form, 'id')]);
    if (!w) return 'Worker not found.';
    const [stationId, slotText] = text(form, 'place').split('|');
    const slot = stationId ? Number(slotText) : null;
    if (stationId) {
      const [taken] = await q("select full_name from workers where station_id = $1 and pair_slot = $2 and status = 'active' and id <> $3", [stationId, slot, w.id]);
      if (taken) return `That slot already belongs to ${taken.full_name}.`;
    }
    await q('update workers set station_id = $1, pair_slot = $2 where id = $3', [stationId || null, slot, w.id]);
    const [v] = await q('select station, zone from v_workers where id = $1', [w.id]);
    return stationId
      ? `${w.full_name} (${w.code}) now works ${v.station} ${v.zone}, slot ${slot}. Generate the next week to give them shifts.`
      : `${w.full_name} (${w.code}) is now a reserve (no rotation shifts).`;
  });
}

// New station: a 2-letter code and a name. The rules never depend on the station's name.
export async function addStation(form: FormData) {
  await onBranch(form, async (q, branchId) => {
    const code = text(form, 'code').toUpperCase(), name = text(form, 'name');
    if (!/^[A-Z]{2}$/.test(code) || !name) return 'A station needs a 2-letter code (e.g. PZ) and a name.';
    await q(`insert into stations (branch_id, code, name, sort)
             values ($1, $2, $3, (select coalesce(max(sort), 0) + 1 from stations where branch_id = $1))`, [branchId, code, name]);
    return `Station ${name} (${code}) added.`;
  });
}
