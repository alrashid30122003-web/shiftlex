'use server';
// Buttons on the staff page. Nothing is ever deleted: a worker who leaves is archived.
import { redirect } from 'next/navigation';
import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query } from '@/lib/db';
import { archiveWorker as archive, unarchiveWorker } from '@/lib/archive';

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

// station + work pattern + the week of the cycle the person starts in (checked against the pattern's length)
async function place(q: Query, form: FormData) {
  const stationId = text(form, 'station_id') || null;
  const patternId = stationId ? text(form, 'pattern_id') || null : null;
  let week = Math.max(1, Number(text(form, 'pattern_week')) || 1);
  if (patternId) {
    const [p] = await q('select weeks from patterns where id = $1', [patternId]);
    if (!p) return { error: 'Pattern not found.' };
    week = Math.min(week, p.weeks);
  }
  return { stationId, patternId, week };
}

// New worker: the database gives the next code (B-019 …) itself. Station and pattern decide their shifts.
export async function addWorker(form: FormData) {
  await onBranch(form, async (q, branchId) => {
    const fullName = text(form, 'full_name');
    const citizenship = text(form, 'citizenship') === 'NONEU' ? 'NONEU' : 'EU';
    const permit = citizenship === 'NONEU' ? text(form, 'permit_expires') || null : null;
    if (!fullName) return 'Please enter the worker’s name.';
    if (citizenship === 'NONEU' && !permit) return 'For a worker from outside the EU, fill in the date the residence permit runs out. Employers must check it (Directive 2009/52/EC Art. 4).';
    const p = await place(q, form);
    if ('error' in p) return p.error!;
    const [w] = await q(
      `insert into workers (branch_id, full_name, station_id, pattern_id, pattern_week, phone, citizenship, permit_expires)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [branchId, fullName, p.stationId, p.patternId, p.week, text(form, 'phone') || null, citizenship, permit]);
    const [v] = await q('select code from v_workers where id = $1', [w.id]);
    return `Added ${fullName} with code ${v.code}.${p.patternId ? ' Generate the next week to give them shifts.' : ''}`;
  });
}

// Archive (the confirmation dialog's button): the manager gives the last working day. Afterwards the page shows the
// green bar with Undo; if it could not be done, the dialog opens again with the reason.
export async function archiveWorker(form: FormData) {
  const s = await requireRole('manager', 'gm');
  const letter = branchLetterFor(s, String(form.get('branch')));
  const id = text(form, 'id');
  let done: { ok: boolean; msg: string };
  try {
    done = await asUser(s.userId, (q) => archive(q, id, text(form, 'last_day')));
  } catch (e) {
    done = { ok: false, msg: `Not saved: ${(e as Error).message}` };
  }
  redirect(done.ok ? `/staff?branch=${letter}&archived=${id}` : `/staff?branch=${letter}&archive=${id}&msg=${encodeURIComponent(done.msg)}`);
}

// Undo on the green bar: the worker is active again and the removed shifts come back. (The worker is bound to the button.)
export async function undoArchive(workerId: string, form: FormData) {
  await onBranch(form, async (q) => (await unarchiveWorker(q, workerId)).msg);
}

// The 2-SD notice was sent to Sodra: tick the deadline off. (The deadline is bound to the button.)
export async function markSodraSent(deadlineId: string, form: FormData) {
  await onBranch(form, async (q) => {
    const [d] = await q('update deadlines set done_at = app_now() where id = $1 and done_at is null returning id', [deadlineId]);
    return d ? 'Marked as sent to Sodra.' : 'That deadline was already ticked off.';
  });
}

// Give a worker another station, work pattern or start week, or make them a reserve. Only weeks generated after this
// change follow it; shifts that already exist stay as they are (change them on the schedule if needed).
export async function changePlace(form: FormData) {
  await onBranch(form, async (q) => {
    const [w] = await q('select id, code, full_name from v_workers where id = $1', [text(form, 'id')]);
    if (!w) return 'Worker not found.';
    const p = await place(q, form);
    if ('error' in p) return p.error!;
    await q('update workers set station_id = $1, pattern_id = $2, pattern_week = $3 where id = $4', [p.stationId, p.patternId, p.week, w.id]);
    const [v] = await q('select station, zone, pattern from v_workers where id = $1', [w.id]);
    if (!p.stationId) return `${w.full_name} (${w.code}) is now a reserve (no shifts from a pattern).`;
    return p.patternId
      ? `${w.full_name} (${w.code}) now works ${v.station} ${v.zone}, “${v.pattern}” starting in week ${p.week}. Generate the next week to give them shifts.`
      : `${w.full_name} (${w.code}) now works ${v.station} ${v.zone}, without a pattern (shifts only by hand).`;
  });
}

// How many people a station needs each day (the schedule warns when fewer are planned).
export async function setHeadcount(stationId: string, form: FormData) {
  await onBranch(form, async (q) => {
    const n = Math.round(Number(text(form, 'headcount')));
    if (!(n >= 1 && n <= 50)) return 'People needed per day: 1 to 50.';
    const [st] = await q('update stations set headcount = $1 where id = $2 returning name', [n, stationId]);
    return st ? `${st.name} needs ${n} ${n === 1 ? 'person' : 'people'} a day.` : 'Station not found.';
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
