// The hours hand-over act: the paper between two companies of a group for the hours that people of one restaurant
// worked in the other one during a month. One act per pair "lent → received" and month, numbered B-C-2026-10.
// Its lines are fixed when the lending restaurant closes the month; the two managers then confirm it in ShiftLex.
// The PDF is made from the record whenever it is opened (src/app/acts/[id]/route.ts), so it always shows who has
// confirmed and who has not.
import type { Query } from './db';

// one lent shift on the act
export type ActLine = { day: string; code: string; name: string; zone: string; start: string; end: string; hours: number; rate: number; accepted: string | null };
export type Act = {
  id: string; number: string; month: string; hours: number; lines: ActLine[]; created: string;
  from: { letter: string; name: string; company: string }; to: { letter: string; name: string; company: string };
  fromConfirmed: { at: string; by: string } | null; toConfirmed: { at: string; by: string } | null;
};

// 'B', 'C', '2026-10' → 'B-C-2026-10'
export const actNumber = (from: string, to: string, month: string) => `${from}-${to}-${month}`;

// What the act is waiting for, in the words of the page.
export function actStatus(a: Pick<Act, 'from' | 'to' | 'fromConfirmed' | 'toConfirmed'>): string {
  if (a.fromConfirmed && a.toConfirmed) return 'confirmed by both';
  if (a.fromConfirmed) return `waiting for Manager ${a.to.letter}`;
  if (a.toConfirmed) return `waiting for Manager ${a.from.letter}`;
  return `waiting for Manager ${a.from.letter} and Manager ${a.to.letter}`;
}

const SELECT = `
  select a.id, a.number, to_char(a.month, 'YYYY-MM') as month, a.hours::float as hours, a.lines,
         to_char(a.created_at at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as created,
         fb.letter as from_letter, fb.name as from_name, fc.name as from_company,
         tb.letter as to_letter, tb.name as to_name, tc.name as to_company,
         to_char(a.from_confirmed_at at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as from_at, a.from_confirmed_by,
         to_char(a.to_confirmed_at at time zone 'Europe/Vilnius', 'YYYY-MM-DD HH24:MI') as to_at, a.to_confirmed_by
  from lending_acts a
  join branches fb on fb.id = a.from_branch join companies fc on fc.id = fb.company_id
  join branches tb on tb.id = a.to_branch join companies tc on tc.id = tb.company_id`;
/* eslint-disable @typescript-eslint/no-explicit-any -- rows come from SQL */
const shape = (r: any): Act => ({
  id: r.id, number: r.number, month: r.month, hours: r.hours, lines: r.lines, created: r.created,
  from: { letter: r.from_letter, name: r.from_name, company: r.from_company }, to: { letter: r.to_letter, name: r.to_name, company: r.to_company },
  fromConfirmed: r.from_at ? { at: r.from_at, by: r.from_confirmed_by } : null, toConfirmed: r.to_at ? { at: r.to_at, by: r.to_confirmed_by } : null,
});

// The acts the person who is asking may see (the database decides: both restaurants of an act and their general manager).
// `where` narrows it: one act, one restaurant's month, or everything.
export async function loadActs(q: Query, where: { id: string } | { branchId: string; month: string } | Record<string, never> = {}): Promise<Act[]> {
  if ('id' in where) return (await q(`${SELECT} where a.id = $1`, [where.id])).map(shape);
  if ('branchId' in where) {
    return (await q(`${SELECT} where (a.from_branch = $1 or a.to_branch = $1) and a.month = $2::date order by a.number`, [where.branchId, `${where.month}-01`])).map(shape);
  }
  return (await q(`${SELECT} order by a.month desc, a.number`)).map(shape);
}
