// The manager's Staff & stations list, worked out without the page: each person's login state and document state,
// the summary line at the top, the filters, and the grouping by station (in pairs: the person on the long week now
// first, then the partner, then anyone else at that station; people without a station come last as reserves).
import type { Query } from './db';
import { isoWeek } from './dates';
import { checklist, type Item } from './papers';
import { longWeekParity, type Pattern } from './rotation';

export type LoginKind = 'active' | 'waiting' | 'demo' | 'off' | 'none';
// logins_of() says demo / off / expired / new / active; "waiting" = invited but never logged in (new or too old)
export const loginKind = (state: string | null | undefined): LoginKind =>
  state === 'active' ? 'active' : state === 'new' || state === 'expired' ? 'waiting' : state === 'demo' ? 'demo' : state === 'off' ? 'off' : 'none';

export const FILTERS = ['all', 'nologin', 'docs', 'noneu', 'expiring', 'missing'] as const;
export type Filter = (typeof FILTERS)[number];
export const isFilter = (x: unknown): x is Filter => FILTERS.includes(x as Filter);
export const CHIPS: Filter[] = ['all', 'nologin', 'docs', 'noneu'];   // the chips under the search box (the other two come from the summary)

export type Row = {
  id: string; code: string; full_name: string; station_id: string | null; station: string | null; zone: string | null;
  phone: string | null; citizenship: string; pattern_id: string | null; pattern: string | null; pattern_week: number; seq: number;
  login: LoginKind; items: Item[]; permit: string | null;   // permit = last day of the residence permit (non-EU only)
  parity: 'odd' | 'even' | null;                             // the weeks in which this person has the long week
  longNow: boolean | null;                                   // has the long week in the week of today
};

function monthEnd(today: string) {
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);   // day 0 of the next month = the last day of this one
}
// a paper that runs out (or is due) from today to the end of this month
export const expiringThisMonth = (items: Item[], today: string) => items.filter((i) => i.status === 'soon' && i.date !== null && i.date <= monthEnd(today));
export const missingItems = (items: Item[]) => items.filter((i) => i.status === 'missing' || i.status === 'expired');
export const soonItems = (items: Item[]) => items.filter((i) => i.status === 'soon');
const notLoggedIn = (r: Row) => r.login === 'waiting' || r.login === 'none';

export function summary(rows: Row[], today: string) {
  return {
    active: rows.length,
    notLoggedIn: rows.filter(notLoggedIn).length,
    expiring: rows.reduce((n, r) => n + expiringThisMonth(r.items, today).length, 0),
    missing: rows.reduce((n, r) => n + missingItems(r.items).length, 0),
  };
}

export function matches(r: Row, f: Filter, search: string, today: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const text = [r.code, r.full_name, r.station ?? '', r.zone ?? '', r.phone ?? '', (r.phone ?? '').replace(/\s/g, '')].join(' ').toLowerCase();
  if (!words.every((w) => text.includes(w))) return false;
  switch (f) {
    case 'nologin': return notLoggedIn(r);
    case 'docs': return r.items.some((i) => i.status !== 'valid');
    case 'noneu': return r.citizenship !== 'EU';
    case 'expiring': return expiringThisMonth(r.items, today).length > 0;
    case 'missing': return missingItems(r.items).length > 0;
    default: return true;
  }
}

export type Group = { station: { id: string; name: string; zone: string } | null; rows: Row[] };
// In station order; inside a station: long week now, the partner, other patterns by their start week, no pattern.
export function groupRows(stations: { id: string; name: string; code: string }[], letter: string, rows: Row[]): Group[] {
  const rank = (r: Row) => (r.pattern_id ? (r.longNow === true ? 0 : r.longNow === false ? 1 : 2) : 3);
  const order = (a: Row, b: Row) => rank(a) - rank(b) || a.pattern_week - b.pattern_week || a.seq - b.seq;
  const groups: Group[] = stations.map((st) => ({
    station: { id: st.id, name: st.name, zone: `${letter}-${st.code}` },
    rows: rows.filter((r) => r.station_id === st.id).sort(order),
  }));
  const known = new Set(stations.map((st) => st.id));
  const reserves = rows.filter((r) => !r.station_id || !known.has(r.station_id)).sort((a, b) => a.seq - b.seq);
  return reserves.length ? [...groups, { station: null, rows: reserves }] : groups;
}

// The week label's facts: in which weeks this person has the long week, and whether that is now.
export function weekFacts(p: Pick<Pattern, 'weeks' | 'anchor' | 'days'> | undefined, startWeek: number, today: string) {
  const parity = p ? longWeekParity(p, startWeek, today) : null;
  return { parity, longNow: parity ? parity === (isoWeek(today) % 2 === 0 ? 'even' : 'odd') : null };
}

type Facts = { id: string; citizenship: string; contract_type: 'permanent' | 'fixed'; contract_until: string | null };
type DateRow = { worker_id: string; kind: string; file_id: string | null; expires: string | null; has_file: boolean };
type CheckRow = { worker_id: string; kind: string; done_on: string | null; next_by: string };


// Everyone's checklist in a branch at once (four queries, whatever the number of people).
export async function branchChecklists(q: Query, workerIds: string[], today: string) {
  // one after the other: they share the page's database connection
  const facts = await q<Facts>('select id, citizenship, contract_type, contract_until::text as contract_until from workers where id = any($1::uuid[])', [workerIds]);
  const contracts = await q<{ worker_id: string; id: string }>(`select distinct on (worker_id) worker_id, id from worker_files where worker_id = any($1::uuid[]) and kind = 'contract'
                                          order by worker_id, uploaded_at desc, id`, [workerIds]);
  const dates = await q<DateRow>('select worker_id, kind, file_id, expires::text as expires, has_file from v_paper_dates where worker_id = any($1::uuid[])', [workerIds]);
  const checks = await q<CheckRow>(`select distinct on (worker_id, kind) worker_id, kind, done_on::text as done_on, next_by::text as next_by from worker_checks
                 where worker_id = any($1::uuid[]) order by worker_id, kind, entered_at desc, id`, [workerIds]);
  return new Map(facts.map((w) => [w.id, checklist(w, contracts.find((c) => c.worker_id === w.id)?.id ?? null,
    dates.filter((d) => d.worker_id === w.id), checks.filter((c) => c.worker_id === w.id), today)]));
}
