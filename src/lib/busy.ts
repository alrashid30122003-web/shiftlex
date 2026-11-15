// Busy days: a day — or several days in a row, e.g. Friday to Sunday — when the restaurant expects more guests, so
// stations need more people than usual. The manager says how many people each station needs and why. The schedule then
// shows where too few people are planned, so shifts can be added before the week is sent to workers.
// There is no "usual busy weekday": a quiet weekend needs each station's normal number (1 unless changed on the Staff page).
// Runs as the logged-in manager, so the database's row-level security decides whose busy days they may see and change.
import type { Query } from './db';
import { getClock } from './clock';
import { addDays, dayLabel, isoWeek, mondayOf } from './dates';

export type BusyDay = { day: string; note: string; needs: Record<string, number> };
export type StationNeed = { id: string; name?: string; headcount?: number };
export const MAX_BUSY_DAYS = 14;

// How many people a station needs on a day: the busy day's number if there is one, otherwise the station's normal number.
export const need = (st: StationNeed, day: string, busy: BusyDay[]) => busy.find((b) => b.day === day)?.needs[st.id] ?? st.headcount ?? 1;

// Every day from..to ('YYYY-MM-DD'), or null if the dates are not a sensible range (at most 14 days).
export function daysInRange(from: string, to: string): string[] | null {
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  if (!ok(from) || !ok(to) || to < from) return null;
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) { out.push(d); if (out.length > MAX_BUSY_DAYS) return null; }
  return out;
}
export const rangeLabel = (from: string, to: string) => (from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`);

// "Grill 2, Bar 3": the stations whose number differs from the normal one.
export const needsSummary = (needs: Record<string, number>, stations: StationNeed[]) =>
  stations.filter((st) => needs[st.id] !== undefined && needs[st.id] !== (st.headcount ?? 1)).map((st) => `${st.name} ${needs[st.id]}`).join(', ');

// Days in a row with the same numbers and note are shown as one line: Fri 20 – Sun 22.
export function groupBusy(busy: BusyDay[]) {
  const same = (a: BusyDay, b: BusyDay) => a.note === b.note && JSON.stringify(Object.entries(a.needs).sort()) === JSON.stringify(Object.entries(b.needs).sort());
  const out: { from: string; to: string; note: string; needs: Record<string, number> }[] = [];
  for (const b of [...busy].sort((x, y) => x.day.localeCompare(y.day))) {
    const last = out[out.length - 1];
    if (last && addDays(last.to, 1) === b.day && same({ day: last.to, note: last.note, needs: last.needs }, b)) last.to = b.day;
    else out.push({ from: b.day, to: b.day, note: b.note, needs: b.needs });
  }
  return out;
}

export async function busyDays(q: Query, branchId: string, from: string, to: string): Promise<BusyDay[]> {
  return q<BusyDay>('select day::text as day, note, needs from busy_days where branch_id = $1 and not cancelled and day between $2 and $3 order by day', [branchId, from, to]);
}

// "Copy from last busy day": the latest busy day before `day`; if there is none, the one saved most recently.
export async function lastBusyDay(q: Query, branchId: string, day: string): Promise<BusyDay | null> {
  const [last] = await q<BusyDay>(`select day::text as day, note, needs from busy_days where branch_id = $1 and not cancelled and day <> $2::date
                                   order by (day < $2::date) desc, case when day < $2::date then day end desc, saved_at desc, day desc limit 1`, [branchId, day]);
  return last ?? null;
}

export type BusyResult = { ok: boolean; msg: string };

// Save one set of numbers and one note for every day from..to.
export async function saveBusyDays(q: Query, userId: string, branchId: string, from: string, to: string, needs: Record<string, unknown>, note: string): Promise<BusyResult> {
  const days = daysInRange(from, to);
  if (!days) return { ok: false, msg: `Choose the first and the last busy day. They can be at most ${MAX_BUSY_DAYS} days in a row.` };
  const { today } = await getClock(q);
  if (from < today) return { ok: false, msg: 'A busy day cannot be in the past.' };
  const stations = await q<StationNeed & { name: string }>('select id, name, headcount from stations where branch_id = $1 order by sort', [branchId]);
  const clean: Record<string, number> = {};
  for (const st of stations) {
    const n = needs[st.id] === undefined || needs[st.id] === '' ? (st.headcount ?? 1) : Number(needs[st.id]);
    if (!Number.isInteger(n) || n < 1 || n > 50) return { ok: false, msg: `People needed at ${st.name}: a whole number from 1 to 50.` };
    clean[st.id] = n;
  }
  const changed = needsSummary(clean, stations);
  if (!changed) return { ok: false, msg: 'These are the normal numbers for every station. Raise at least one, or press Cancel.' };
  const saved = await q(`insert into busy_days (branch_id, day, needs, note, saved_by, saved_at)
                         select $1::uuid, d, $3::jsonb, $4::text, $5::uuid, app_now() from unnest($2::date[]) d
                         on conflict (branch_id, day) do update set needs = excluded.needs, note = excluded.note, cancelled = false,
                                                                    saved_by = excluded.saved_by, saved_at = excluded.saved_at returning day`,
    [branchId, days, JSON.stringify(clean), note.trim().slice(0, 200), userId]);
  return { ok: true, msg: `Busy ${saved.length === 1 ? 'day' : 'days'} saved: ${rangeLabel(from, to)} · ${changed}. The schedule now shows where more people are needed.` };
}

// Back to normal days (the rows are kept, marked as cancelled).
export async function removeBusyDays(q: Query, branchId: string, from: string, to: string): Promise<BusyResult> {
  const days = daysInRange(from, to);
  if (!days) return { ok: false, msg: 'Choose the first and the last day.' };
  const done = await q('update busy_days set cancelled = true where branch_id = $1 and day = any($2::date[]) and not cancelled returning day', [branchId, days]);
  return done.length ? { ok: true, msg: `${rangeLabel(from, to)}: back to the normal number of people.` } : { ok: false, msg: 'Those days were not marked as busy.' };
}

// Every Monday each branch manager gets one Inbox message: "Busy weekend coming?", with a link that opens next week's
// schedule on the busy-day form for Friday to Sunday. Next week has to be sent to workers today to give 7 days' notice
// (Art. 115(2)), so this is the moment to say if the weekend needs more people.
// Whoever runs first on a Monday (the server's timer, the cron address or the demo clock) sends it; the others find it done.
export const BUSY_REMINDER_TITLE = 'Busy weekend coming? Set it now, so you can send the schedule to workers 7 days ahead';

export async function mondayReminder(q: Query): Promise<string[]> {
  const [due] = await q<{ today: string }>(`update settings set busy_reminded = app_today()
    where extract(isodow from app_today()) = 1 and busy_reminded is distinct from app_today() returning app_today()::text as today`);
  if (!due) return [];
  const next = addDays(mondayOf(due.today), 7), friday = addDays(next, 4), sunday = addDays(next, 6);
  const body = `Next weekend is ${rangeLabel(friday, sunday)}. If you expect more guests, mark those days as busy and say how many people each station needs. `
    + `Week ${isoWeek(next)} starts on ${dayLabel(next)}: send it to workers today to give them 7 days’ notice.`;
  let sent = 0;
  for (const b of await q('select id, letter from branches order by letter')) {
    for (const m of await q('select managers_of($1) as id', [b.id])) {
      await q('select notify($1, null, $2, $3, $4, false, false)', [m.id, BUSY_REMINDER_TITLE, body, `/schedule?branch=${b.letter}&week=${next}&busy=${friday}_${sunday}`]);
      sent++;
    }
  }
  return sent ? [`busy-weekend reminder to ${sent} manager${sent === 1 ? '' : 's'}`] : [];
}
