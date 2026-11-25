'use server';
// Buttons on the staff page. Nothing is ever deleted: a worker who leaves is archived.
import { redirect } from 'next/navigation';
import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser, type Query } from '@/lib/db';
import { archiveWorker as archive, unarchiveWorker } from '@/lib/archive';
import { staffTexts, type StaffTexts } from '@/lib/staff-texts';
import { isLang } from '@/lib/worker-texts';
import { isFilter } from '@/lib/staff';

const ID = /^[0-9a-f-]{36}$/;
const TABS = ['details', 'login', 'papers'];
type Done = string | { msg: string; worker?: string; tab?: string; add?: boolean };

// Shared by all buttons: find the branch, do the work in one transaction, come back with a message. A button inside
// the side panel sends `panel` (the person) and `tab`, so the page opens the panel again where the manager was.
async function onBranch(form: FormData, work: (q: Query, branchId: string, t: StaffTexts) => Promise<Done>) {
  const s = await requireRole('manager', 'gm');
  const t = staffTexts(s.lang);
  const letter = branchLetterFor(s, String(form.get('branch')));
  let done: Exclude<Done, string>;
  try {
    const r = await asUser(s.userId, async (q) => {
      const [branch] = await q('select id from branches where letter = $1', [letter]);
      return work(q, branch.id, t);
    });
    done = typeof r === 'string' ? { msg: r } : r;
  } catch (e) {
    const err = e as { code?: string; message: string };
    done = { msg: err.code === '23505' ? t.codeUsed : t.notSavedBecause(err.message) };
  }
  const panel = done.worker ?? text(form, 'panel'), tab = done.tab ?? text(form, 'tab');
  const where = done.add ? '&add=1' : ID.test(panel) ? `&worker=${panel}${TABS.includes(tab) ? `&tab=${tab}` : ''}` : '';
  // the list behind the panel keeps its filter and search
  const f = text(form, 'f'), q = text(form, 'q').slice(0, 60);
  const keep = `${isFilter(f) && f !== 'all' ? `&f=${f}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  redirect(`/staff?branch=${letter}${keep}${where}&msg=${encodeURIComponent(done.msg)}`);
}
const text = (form: FormData, k: string) => String(form.get(k) ?? '').trim();

// station + work pattern + the week of the cycle the person starts in (checked against the pattern's length)
async function place(q: Query, form: FormData, t: StaffTexts) {
  const stationId = text(form, 'station_id') || null;
  const patternId = stationId ? text(form, 'pattern_id') || null : null;
  let week = Math.max(1, Number(text(form, 'pattern_week')) || 1);
  if (patternId) {
    const [p] = await q('select weeks from patterns where id = $1', [patternId]);
    if (!p) return { error: t.patternNotFound };
    week = Math.min(week, p.weeks);
  }
  return { stationId, patternId, week };
}

// New worker: the database gives the next code (B-019 …) itself. Station and pattern decide their shifts. Afterwards
// the side panel opens on the new person's Login tab (the next thing to do); on a mistake the add panel opens again.
export async function addWorker(form: FormData) {
  await onBranch(form, async (q, branchId, t) => {
    const fullName = text(form, 'full_name');
    const citizenship = text(form, 'citizenship') === 'NONEU' ? 'NONEU' : 'EU';
    const permit = citizenship === 'NONEU' ? text(form, 'permit_expires') || null : null;
    if (!fullName) return { msg: t.nameNeeded, add: true };
    if (citizenship === 'NONEU' && !permit) return { msg: t.permitNeeded, add: true };
    const p = await place(q, form, t);
    if ('error' in p) return { msg: p.error!, add: true };
    const [w] = await q(
      `insert into workers (branch_id, full_name, station_id, pattern_id, pattern_week, phone, citizenship, permit_expires)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [branchId, fullName, p.stationId, p.patternId, p.week, text(form, 'phone') || null, citizenship, permit]);
    const [v] = await q('select code from v_workers where id = $1', [w.id]);
    return { msg: t.added(fullName, v.code, !!p.patternId), worker: w.id, tab: 'login' };
  });
}

// Phone and citizenship (Details tab). A non-EU worker needs the day the residence permit runs out.
export async function saveDetails(form: FormData) {
  await onBranch(form, async (q, _branchId, t) => {
    const citizenship = text(form, 'citizenship') === 'NONEU' ? 'NONEU' : 'EU';
    const permit = citizenship === 'NONEU' ? text(form, 'permit_expires') || null : null;
    if (citizenship === 'NONEU' && !permit) return t.permitNeeded;
    const [w] = await q("update workers set phone = $2, citizenship = $3, permit_expires = $4 where id = $1 and status <> 'archived' returning full_name",
      [text(form, 'id'), text(form, 'phone') || null, citizenship, permit]);
    return w ? t.detailsSaved(w.full_name) : t.workerNotFound;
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
    done = { ok: false, msg: staffTexts(s.lang).notSavedBecause((e as Error).message) };
  }
  redirect(done.ok ? `/staff?branch=${letter}&archived=${id}` : `/staff?branch=${letter}&archive=${id}&msg=${encodeURIComponent(done.msg)}`);
}

// Undo on the green bar: the worker is active again and the removed shifts come back. (The worker is bound to the button.)
export async function undoArchive(workerId: string, form: FormData) {
  await onBranch(form, async (q) => (await unarchiveWorker(q, workerId)).msg);
}

// The 2-SD notice was sent to Sodra: tick the deadline off. (The deadline is bound to the button.)
export async function markSodraSent(deadlineId: string, form: FormData) {
  await onBranch(form, async (q, _branchId, t) => {
    const [d] = await q('update deadlines set done_at = app_now() where id = $1 and done_at is null returning id', [deadlineId]);
    return d ? t.sodraMarked : t.sodraAlready;
  });
}

// Give a worker another station, work pattern or start week, or make them a reserve. Only weeks generated after this
// change follow it; shifts that already exist stay as they are (change them on the schedule if needed).
export async function changePlace(form: FormData) {
  await onBranch(form, async (q, _branchId, t) => {
    const [w] = await q('select id, code, full_name from v_workers where id = $1', [text(form, 'id')]);
    if (!w) return t.workerNotFound;
    const p = await place(q, form, t);
    if ('error' in p) return p.error!;
    await q('update workers set station_id = $1, pattern_id = $2, pattern_week = $3 where id = $4', [p.stationId, p.patternId, p.week, w.id]);
    const [v] = await q('select station, zone, pattern from v_workers where id = $1', [w.id]);
    if (!p.stationId) return t.nowReserve(w.full_name, w.code);
    return p.patternId ? t.nowWorks(w.full_name, w.code, v.station, v.zone, v.pattern, p.week) : t.nowWorksByHand(w.full_name, w.code, v.station, v.zone);
  });
}

// How many people a station needs each day (the schedule warns when fewer are planned).
export async function setHeadcount(stationId: string, form: FormData) {
  await onBranch(form, async (q, _branchId, t) => {
    const n = Math.round(Number(text(form, 'headcount')));
    if (!(n >= 1 && n <= 50)) return t.headcountRange;
    const [st] = await q('update stations set headcount = $1 where id = $2 returning name', [n, stationId]);
    return st ? t.headcountSaved(st.name, n) : t.stationNotFound;
  });
}

// New station: a 2-letter code and a name. The rules never depend on the station's name.
export async function addStation(form: FormData) {
  await onBranch(form, async (q, branchId, t) => {
    const code = text(form, 'code').toUpperCase(), name = text(form, 'name');
    if (!/^[A-Z]{2}$/.test(code) || !name) return t.stationNeeds;
    await q(`insert into stations (branch_id, code, name, sort)
             values ($1, $2, $3, (select coalesce(max(sort), 0) + 1 from stations where branch_id = $1))`, [branchId, code, name]);
    return t.stationAdded(name, code);
  });
}

// LT / EN at the top of the page: saved with the manager's login, like a worker's choice. `letter` = the branch shown.
export async function setStaffLang(lang: string, letter: string) {
  const s = await requireRole('manager', 'gm');
  if (isLang(lang)) await asUser(s.userId, (q) => q('select set_my_lang($1)', [lang]));
  redirect(`/staff?branch=${branchLetterFor(s, letter)}`);
}
