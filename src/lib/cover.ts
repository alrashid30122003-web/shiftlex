// Finding a cover for an open shift. Cover is always an OFFER, never an order; one offer at a time.
// Candidates, in this order, each checked with the rules engine (R1–R8, R10–R11) before they are asked:
//   1 the same-station partner on a rest day · 2 someone trained for the station on a rest day
//   3 the same station in another branch (lending between companies: the other manager must approve; a GM's offer counts as approved)
// After a decline or an expired offer, the next candidate IN THE BRANCH is asked automatically. Lending is never automatic.
import type { Query, Row } from './db';
import { addDays, dayLabel, dayMonth } from './dates';
import { checkWorker, hours, type Violation, type WorkShift } from './rules/rules';
import { explain } from './rules/messages';

// The system's own login (seed.sql): automatic steps are done and logged as "ShiftLex (automatic)".
export const SYSTEM_USER = '00000000-0000-0000-0000-000000000001';
export type Actor = { userId: string; role: 'manager' | 'gm' };

export type Candidate = {
  id: string; code: string; full_name: string; branch: string; branch_id: string;
  tier: 1 | 2 | 3; tierLabel: string; hours: number; away: boolean; problems: Violation[]; asked: string | null;
  cantWork: boolean;     // said they can't work that day (an approved request): not offered
  wantsExtra: boolean;   // asked for extra shifts
  reserve: boolean;   // not on a station of their own
};

type Person = { id: string; code: string; full_name: string; branch: string; branch_id: string; station_id: string | null; station_code: string | null; trained: string[] };

export async function loadCover(q: Query, coverId: string) {
  const [cover] = await q<CoverTarget & Row>(
    `select c.*, sh.station_id, sh.day, sh.start_time, sh.end_time, sh.rate, sh.break_minutes, sh.worker_id as taken_by, st.code as station_code,
            st.name as station, b.letter as branch, b.letter || '-' || st.code as zone, sick.worker_id as sick_worker
     from covers c join shifts sh on sh.id = c.open_shift_id join stations st on st.id = sh.station_id
     join branches b on b.id = c.branch_id left join shifts sick on sick.id = c.sick_shift_id where c.id = $1`, [coverId]);
  return cover;
}

// The hours somebody is needed for: an open shift that has a cover row, or — before the manager has said yes to a
// leave-early request — just the remaining hours of that shift (no open shift yet, so nobody from another branch).
export type CoverTarget = {
  branch_id: string; station_id: string; station_code: string; station: string; day: string; start_time: string; end_time: string;
  rate: number | string; break_minutes?: number; sick_worker: string | null; open_shift_id: string | null; pay_rate?: number | string | null;
};
// A takeover planned at least 7 days ahead is ordinary planned work at 1× (Art. 115(2)); everything else is extra work
// on a rest day, paid at least 2× (Art. 144(1)).
export const plannedInTime = (c: Pick<CoverTarget, 'pay_rate'>) => c.pay_rate != null && Number(c.pay_rate) < 2;
export const payFor = (c: Pick<CoverTarget, 'pay_rate' | 'rate'>) => (plannedInTime(c) ? Math.max(Number(c.rate), Number(c.pay_rate)) : Math.max(Number(c.rate), 2));

// Everyone who could take the shift, best first, with the result of the Labour Code check.
// The offers of one replacement, oldest first, each with the name and restaurant of the person asked.
// A manager may not read another restaurant's staff list, so for a person lent from there the name comes from the
// list of people who may be asked (other_branch_candidates), the same list the panel shows. Before 25 Nov 2026 such
// an offer was left out (an inner join), so the panel did not see that a question was open and kept its buttons.
export async function coverOffers(q: Query, coverId: string): Promise<Row[]> {
  const rows = await q('select o.*, w.full_name, w.branch from offers o left join v_workers w on w.id = o.worker_id where o.cover_id = $1 order by o.created_at', [coverId]);
  if (rows.some((r) => !r.full_name)) {
    const c = await loadCover(q, coverId);
    const others = c.open_shift_id ? await q<{ id: string; full_name: string; branch: string }>('select id, full_name, branch from other_branch_candidates($1)', [c.open_shift_id]) : [];
    for (const r of rows.filter((x) => !x.full_name)) {
      const p = others.find((x) => x.id === r.worker_id);
      r.full_name = p?.full_name ?? 'a colleague from another restaurant';
      r.branch = p?.branch ?? null;
    }
  }
  return rows;
}

export async function rankCandidates(q: Query, coverId: string): Promise<Candidate[]> {
  return rankFor(q, await loadCover(q, coverId), await q('select worker_id, status from offers where cover_id = $1', [coverId]));
}

export async function rankFor(q: Query, c: CoverTarget, asked: { worker_id: string; status: string }[] = []): Promise<Candidate[]> {
  const own = await q<Person>(`select id, code, full_name, branch, branch_id, station_id, station_code, trained from v_workers
                       where branch_id = $1 and status = 'active'`, [c.branch_id]);
  const others = c.open_shift_id ? await q<Person>('select * from other_branch_candidates($1)', [c.open_shift_id]) : [];
  const people = [
    ...own.filter((w) => w.station_id === c.station_id).map((w) => ({ ...w, tier: 1 as const, tierLabel: 'pair partner, rest day' })),
    ...own.filter((w) => w.station_id !== c.station_id && w.trained.includes(c.station_code)).map((w) => ({ ...w, tier: 2 as const, tierLabel: `trained for ${c.station.toLowerCase()}` })),
    ...others.map((w) => ({ ...w, tier: 3 as const, tierLabel: `branch ${w.branch} · needs Manager ${w.branch}’s approval` })),
  ].filter((w) => w.id !== c.sick_worker);
  if (people.length === 0) return [];

  const shifts = await q<WorkShift>('select * from candidate_shifts($1::uuid[], $2, $3)', [people.map((p) => p.id), addDays(c.day, -7), addDays(c.day, 7)]);
  // days they can't work and who would like extra shifts (worker requests; read through functions, also for other restaurants)
  const cant = new Set((await q<{ o_worker: string }>('select o_worker from cant_work($1::uuid[], $2, $2)', [people.map((p) => p.id), c.day])).map((r) => r.o_worker));
  const extra = new Set((await q<{ id: string }>('select wants_extra($1::uuid[]) as id', [people.map((p) => p.id)])).map((r) => r.id));
  return people.map((p) => {
    const theirs = shifts.filter((s) => s.worker_id === p.id);
    const away = theirs.some((s) => (s.kind === 'sick' || s.kind === 'leave') && (s.day === c.day || s.day === addDays(c.day, -1)));
    // the hours as they would stand in this person's week: R1–R8 are checked on every 7-day window around the day
    // (Art. 114, 115, 122), R10 that extra work on a rest day is paid double (Art. 144)
    const cover: WorkShift = { id: 'cover', worker_id: p.id, day: c.day, start_time: c.start_time, end_time: c.end_time,
      kind: p.tier === 3 ? 'lent' : plannedInTime(c) ? 'planned' : 'cover', rate: payFor(c), station_id: c.station_id, break_minutes: c.break_minutes };
    const problems = checkWorker([...theirs, cover], { from: c.day, to: c.day }).filter((v) => v.level === 'error');
    const week = theirs.filter((s) => s.day > addDays(c.day, -7) && s.day < addDays(c.day, 7) && s.kind !== 'sick');
    return { id: p.id, code: p.code, full_name: p.full_name, branch: p.branch, branch_id: p.branch_id, tier: p.tier, tierLabel: p.tierLabel, reserve: !p.station_id,
      hours: week.reduce((h, s) => h + hours(s), 0), away, problems, asked: asked.find((a) => a.worker_id === p.id)?.status ?? null,
      cantWork: cant.has(p.id), wantsExtra: extra.has(p.id) };
  }).sort((a, b) => a.tier - b.tier || Number(a.away || a.cantWork) - Number(b.away || b.cantWork) || a.problems.length - b.problems.length || a.hours - b.hours || a.code.localeCompare(b.code));
}

const canAsk = (x: Candidate) => !x.away && !x.cantWork && x.problems.length === 0 && x.asked === null;

// Sends one offer. Another branch's worker: waits for their manager's approval, unless a (human) GM sends it.
export async function sendOffer(q: Query, coverId: string, workerId: string, actor: Actor, automatic = false): Promise<string> {
  const c = await loadCover(q, coverId);
  if (c.status !== 'open' || c.taken_by) return 'This shift is already covered.';
  const [busy] = await q("select 1 from offers where cover_id = $1 and status in ('pending', 'awaiting_approval')", [coverId]);
  if (busy) return 'An offer is already waiting for an answer — one offer at a time.';
  const cand = (await rankCandidates(q, coverId)).find((x) => x.id === workerId);
  if (!cand) return 'This worker cannot be offered this shift.';
  if (!canAsk(cand)) return `${cand.full_name} cannot be offered: ${cand.away ? 'sick or on leave' : cand.cantWork ? 'they said they can’t work that day' : cand.asked ? 'already asked' : `it would break the law (${cand.problems.map((v) => explain(v).title.toLowerCase()).join(', ')})`}.`;

  const approved = cand.tier < 3 || (actor.role === 'gm' && actor.userId !== SYSTEM_USER);
  const rate = payFor(c);
  // someone's remaining hours (leave early / come late): the offer names the person they take over from
  const [leave] = await q('select worker_name from leave_requests where takeover_shift_id = $1', [c.open_shift_id]);
  const [offer] = await q(
    `insert into offers (cover_id, worker_id, tier, status, day, start_time, end_time, zone, rate, created_by, created_at, approved_by, sent_at, expires_at, takeover_of)
     select $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, app_now(), $11,
            case when $12 then app_now() end, case when $12 then app_now() + offer_expiry end, $13 from settings
     returning id, expires_at`,
    [coverId, workerId, cand.tier, approved ? 'pending' : 'awaiting_approval', c.day, c.start_time, c.end_time, c.zone, rate,
     actor.userId, cand.tier === 3 && approved ? actor.userId : null, approved, leave?.worker_name ?? null]);
  if (approved) {
    await notifyOffer(q, offer.id);
    await q('select log_cover($1, $2, $3)', [coverId, `Offer sent to ${cand.full_name} (${cand.code}) · ${cand.tierLabel}. Reply within 2 h.`, automatic]);
    return `Offer sent to ${cand.full_name} (${cand.code}).`;
  }
  for (const m of await q('select managers_of($1) as id', [cand.branch_id])) {
    await q('select notify($1, null, $2, $3, $4, true, false)', [m.id, `Approval needed: lend ${cand.full_name} (${cand.code}) to branch ${c.branch}`,
      `${c.zone} ${dayLabel(c.day)} ${c.start_time.slice(0, 5)}–${c.end_time.slice(0, 5)} at ${rate}×. Approve or refuse on your schedule page.`, `/schedule?branch=${cand.branch}#requests`]);
  }
  await q('select log_cover($1, $2, $3)', [coverId, `Asked Manager ${cand.branch} to approve lending ${cand.full_name} (${cand.code}).`, automatic]);
  return `Manager ${cand.branch} has been asked to approve lending ${cand.full_name} (${cand.code}).`;
}

// SMS + inbox to the worker. Cover for today or tomorrow is urgent, so it goes out even at night.
async function notifyOffer(q: Query, offerId: string) {
  const [o] = await q(`select o.*, (o.day <= app_today() + 1) as urgent, to_char(o.expires_at at time zone 'Europe/Vilnius', 'HH24:MI') as reply_by,
                         (select w.code from v_workers w where w.id = o.worker_id) as worker_code
                       from offers o where o.id = $1`, [offerId]);
  // "in branch C": said when the shift is not in the worker's own restaurant
  const where = o.worker_code && o.worker_code[0] !== o.zone[0] ? ` in branch ${o.zone[0]}` : '';
  const span = `${o.start_time.slice(0, 5)}–${o.end_time.slice(0, 5)}`;
  if (o.takeover_of) {   // the remaining hours of someone who leaves early or comes late
    await q("select notify(null, $1, $2, $3, $4, true, $5, 'offer', $6)", [o.worker_id, `Can you do ${dayMonth(o.day)} ${span} for ${o.takeover_of}${where}?`,
      `${Number(o.rate) >= 2 ? 'Double pay (2×)' : 'Normal pay'}. Answer on My week by ${o.reply_by}. No reason needed.`, '/me', o.urgent, offerId]);
    return;
  }
  await q("select notify(null, $1, $2, $3, $4, true, $5, 'offer', $6)", [o.worker_id, `Shift offer: ${o.zone} ${dayMonth(o.day)} ${span}`,
    `Paid ${o.rate}× (your rest day). Reply by ${o.reply_by}. Declining is free and never counted against you.`, '/me', o.urgent, offerId]);
}

// The other branch's manager (or the GM) answers a lending request.
export async function approveOffer(q: Query, offerId: string, approve: boolean, actor: Actor): Promise<{ msg: string; coverId: string }> {
  const [o] = await q("select o.*, w.full_name, w.code from offers o join v_workers w on w.id = o.worker_id where o.id = $1 and o.status = 'awaiting_approval'", [offerId]);
  if (!o) return { msg: 'This request is no longer waiting.', coverId: '' };
  if (approve) {
    await q("update offers set status = 'pending', approved_by = $2, sent_at = app_now(), expires_at = app_now() + (select offer_expiry from settings) where id = $1", [offerId, actor.userId]);
    await notifyOffer(q, offerId);
  } else {
    await q("update offers set status = 'refused', approved_by = $2, answered_at = app_now() where id = $1", [offerId, actor.userId]);
  }
  await q('select log_cover($1, $2, false)', [o.cover_id, approve ? `Lending ${o.full_name} (${o.code}) approved. Offer sent.` : `Lending ${o.full_name} (${o.code}) refused.`]);
  return { msg: approve ? `Approved — the offer went to ${o.full_name} (${o.code}).` : `Refused. Branch ${o.zone[0]} has been told.`, coverId: o.cover_id };
}

// Ask the next lawful candidate in the branch (tiers 1–2). If there is none, the manager and GM are told to decide.
export async function sendNextOffer(q: Query, coverId: string, actor: Actor): Promise<string> {
  const c = await loadCover(q, coverId);
  if (c.status !== 'open') return '';
  const [busy] = await q("select 1 from offers where cover_id = $1 and status in ('pending', 'awaiting_approval')", [coverId]);
  if (busy) return '';
  const next = (await rankCandidates(q, coverId)).find((x) => x.tier < 3 && canAsk(x));
  if (next) return sendOffer(q, coverId, next.id, actor, actor.userId === SYSTEM_USER);
  const text = `No more candidates in branch ${c.branch} for ${c.zone} ${dayLabel(c.day)}. Choose someone from another branch (lending) or decide.`;
  await q('select log_cover($1, $2, true)', [coverId, text]);
  for (const m of await q('select managers_of($1) as id union select gm_users($1)', [c.branch_id])) {
    await q('select notify($1, null, $2, $3, $4, true, true)', [m.id, `Cover still open: ${c.zone} ${dayLabel(c.day)}`, text, `/schedule?branch=${c.branch}&cover=${c.open_shift_id}`]);
  }
  return text;
}

// The escalation job. Runs as the system: in demo mode every time the clock is moved with the buttons; on the real date
// once a minute by the server's own timer (src/lib/ticker.ts) or, on serverless hosting, when a scheduler calls /api/cron.
// Every automatic step is written to the cover's timeline, so the manager sees "while you were away".
export async function runEscalation(q: Query): Promise<string[]> {
  const system: Actor = { userId: SYSTEM_USER, role: 'gm' };
  const done: string[] = [];
  // one run at a time, wherever it was started from: a second run waits, then finds the steps already done (no double SMS)
  await q("select pg_advisory_xact_lock(hashtext('shiftlex-escalation'))");
  // 1. offers nobody answered in time → expired (never counted against anyone) → next candidate
  for (const o of await q(`update offers set status = 'expired', answered_at = app_now()
                           where status = 'pending' and expires_at <= app_now() returning cover_id, worker_id`)) {
    const [w] = await q('select full_name from v_workers where id = $1', [o.worker_id]);
    await q('select log_cover($1, $2, true)', [o.cover_id, `No answer from ${w.full_name} in 2 h — offer expired (not counted against them).`]);
    done.push(`offer to ${w.full_name} expired`);
    const next = await sendNextOffer(q, o.cover_id, system);
    if (next) done.push(next);
  }
  // 2. timers since the shift was opened (all are settings)
  const covers = await q(`
    select c.id, c.branch_id, c.open_shift_id, b.letter, b.letter || '-' || st.code as zone, sh.day,
      (select count(*) from offers o where o.cover_id = c.id)::int as offers,
      c.reminded_at is null and app_now() - c.opened_at >= s.remind_after as remind,
      c.auto_offered_at is null and app_now() - c.opened_at >= s.auto_offer_after as auto_offer,
      c.gm_at is null and app_now() - c.opened_at >= s.gm_after as tell_gm,
      c.evening_at is null and app_now() >= ((sh.day - 1) + s.evening_sms) at time zone 'Europe/Vilnius' as evening
    from covers c join shifts sh on sh.id = c.open_shift_id join stations st on st.id = sh.station_id
    join branches b on b.id = c.branch_id cross join settings s
    where c.status = 'open' and sh.day >= app_today()`);
  for (const c of covers) {
    const label = `${c.zone} ${dayLabel(c.day)}`;
    const link = `/schedule?branch=${c.letter}&cover=${c.open_shift_id}`;
    if (c.remind && c.offers === 0) {
      for (const m of await q('select managers_of($1) as id', [c.branch_id])) await q('select notify($1, null, $2, $3, $4, true, false)', [m.id, `Reminder: ${label} still needs a cover`, 'Nobody has been asked yet.', link]);
      await q('update covers set reminded_at = app_now() where id = $1', [c.id]);
      await q('select log_cover($1, $2, true)', [c.id, 'Reminder SMS to the manager (30 min, nobody asked yet).']);
      done.push(`reminder for ${label}`);
    }
    if (c.auto_offer && c.offers === 0) {
      await q('update covers set auto_offered_at = app_now() where id = $1', [c.id]);
      await q('select log_cover($1, $2, true)', [c.id, 'Manager did not act within 1 h — the system offers to candidate 1.']);
      done.push(await sendNextOffer(q, c.id, system));
    }
    const [stillOpen] = await q("select 1 from covers where id = $1 and status = 'open'", [c.id]);
    if (stillOpen && c.tell_gm) {
      for (const g of await q('select gm_users($1) as id', [c.branch_id])) await q('select notify($1, null, $2, $3, $4, true, false)', [g.id, `Escalation: ${label} open for 6 h`, `Branch ${c.letter} has not found a cover yet.`, link]);
      await q('update covers set gm_at = app_now() where id = $1', [c.id]);
      await q('select log_cover($1, $2, true)', [c.id, 'Still open after 6 h — the general manager was told.']);
      done.push(`GM told about ${label}`);
    }
    if (stillOpen && c.evening) {
      for (const m of await q('select managers_of($1) as id union select gm_users($1)', [c.branch_id])) await q('select notify($1, null, $2, $3, $4, true, true)', [m.id, `Tomorrow: ${label} is still open`, 'Evening-before alert.', link]);
      await q('update covers set evening_at = app_now() where id = $1', [c.id]);
      await q('select log_cover($1, $2, true)', [c.id, 'Evening before the shift — SMS to the manager and the general manager.']);
      done.push(`evening alert for ${label}`);
    }
  }
  return done.filter(Boolean);
}
