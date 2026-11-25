export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { getClock } from '@/lib/clock';
import { HOLIDAYS, holidayName, hm, isoWeek, mondayOf, weekDays } from '@/lib/dates';
import { hours as worked } from '@/lib/rules/rules';
import { approvedLeaves } from '@/lib/leave';
import { texts as workerTexts } from '@/lib/worker-texts';
import { scheduleTexts } from '@/lib/schedule-texts';
import { shortRange } from '@/lib/schedule-view';
import { PrintSheet } from '@/components/PrintSheet';
import type { Shift } from '@/components/ScheduleGrid';

// The extra rules of this sheet: a compact table, one line per cell, so a whole restaurant fits on one A4 page lying
// on its side. (PrintSheet adds the paper itself: A4, margins, no menu, no browser date and address.)
const css = `
  .sheet table.week { font-size: 8.5pt; line-height: 1.15; margin: 6pt 0; }
  .sheet table.week th, .sheet table.week td { padding: 1pt 3pt; white-space: nowrap; }
  .sheet table.week td.st { background: #eee; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet table.week th.day { text-align: center; }
  .sheet table.week td.c { text-align: center; }
  .sheet table.week .hol { font-weight: normal; font-size: 7pt; display: block; }
`;

// The week of one restaurant on paper (A4 landscape): branch, week, then the grid by station, one line per person.
// Opened from the "Print week" button on the Schedule page; the browser's print window saves it as a PDF too.
export default async function PrintWeekPage({ searchParams }: { searchParams: Promise<{ branch?: string; week?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const t = scheduleTexts(s.lang), w8 = workerTexts(s.lang);
  const data = await asUser(s.userId, async (q) => {
    const { today } = await getClock(q);
    const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(params.week ?? '') ? params.week! : today);
    const days = weekDays(monday);
    const [branch] = await q(`select b.id, b.name, b.closed_on_holidays, c.name as company from branches b join companies c on c.id = b.company_id where b.letter = $1`, [letter]);
    if (!branch) return null;
    return {
      monday, days, branch,
      stations: await q<{ id: string; code: string; name: string }>('select id, code, name from stations where branch_id = $1 order by sort', [branch.id]),
      workers: await q<{ id: string; code: string; full_name: string; station_id: string | null; pattern_week: number | null }>(
        "select id, code, full_name, station_id, pattern_week from v_workers where branch_id = $1 and status = 'active' order by pattern_week nulls last, full_name", [branch.id]),
      shifts: await q<Shift>('select * from v_shifts where branch = $1 and day between $2 and $3', [letter, days[0], days[6]]),
      splits: await approvedLeaves(q, { branchId: branch.id, from: days[0], to: days[6] }),
      week: (await q('select published_at from schedule_weeks where branch_id = $1 and week_start = $2', [branch.id, monday]))[0],
    };
  });
  if (!data) return <p className="p-8">Branch not found.</p>;
  const { monday, days, branch, stations, workers, shifts, splits, week } = data;
  const sent = week?.published_at ? new Date(week.published_at).toLocaleString(s.lang === 'lt' ? 'lt-LT' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Vilnius' }) : null;
  const printedAt = new Date().toLocaleString(s.lang === 'lt' ? 'lt-LT' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Vilnius' });
  const n = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));
  // people with a shift here who are not this restaurant's active workers (lent in, archived since) are listed too
  const people = [...workers, ...shifts.filter((x) => x.worker_id && !workers.some((w) => w.id === x.worker_id))
    .map((x) => ({ id: x.worker_id!, code: x.worker_code!, full_name: x.worker!, station_id: x.station_id, pattern_week: null }))
    .filter((w, i, all) => all.findIndex((v) => v.id === w.id) === i)];
  const cellText = (sh: Shift | undefined) => {
    if (!sh) return '–';
    if (sh.kind === 'sick') return t.sickWord;
    if (sh.kind === 'leave') return t.leaveWord;
    const early = splits.find((x) => x.shift_id === sh.id), over = splits.find((x) => x.takeover_shift_id === sh.id);
    if (early) return early.mode === 'leave' ? `${hm(sh.start_time)}–${hm(early.at_time)}` : `${hm(early.at_time)}–${hm(sh.end_time)}`;
    if (over) return `${hm(sh.start_time)}–${hm(sh.end_time)}`;
    return [`${hm(sh.start_time)}–${hm(sh.end_time)}`, sh.rate > 1 ? `${sh.rate}×` : '', t.kind(sh.kind)].filter(Boolean).join(' ');
  };
  const closed = (d: string) => Boolean(branch.closed_on_holidays) && HOLIDAYS.has(d);

  return (
    <PrintSheet landscape back={{ href: `/schedule?branch=${letter}&week=${monday}`, label: t.printBack }}
      hint={s.lang === 'lt' ? 'Spausdinimo lange pasirinkite „Išsaugoti kaip PDF“. Popierius A4, gulsčias.' : undefined} button={s.lang === 'lt' ? 'Spausdinti / išsaugoti PDF' : undefined}>
      <style>{css}</style>
      <h1>{t.printTitle}</h1>
      <p className="sub">{t.printSub(branch.company, branch.name, isoWeek(monday), shortRange(monday, days[6], s.lang))}</p>
      <p>{t.printState(sent)}</p>
      <table className="week">
        <thead>
          <tr>
            <th>{t.printName}</th>
            {days.map((d) => <th key={d} className="day">{w8.dayShort(d)}{holidayName(d) && <span className="hol">{closed(d) ? t.closedMark : t.holidayMark}{w8.holiday(holidayName(d)!)}</span>}</th>)}
            <th className="num">{t.printHours}</th>
          </tr>
        </thead>
        <tbody>
          {stations.map((st) => {
            const rows = people.filter((w) => w.station_id === st.id);
            const open = shifts.filter((x) => x.station_id === st.id && !x.worker_id && !splits.some((sp) => sp.takeover_shift_id === x.id));
            if (rows.length === 0 && open.length === 0) return null;
            return [
              <tr key={st.id}><td className="st" colSpan={9}>{st.name} · {letter}-{st.code}</td></tr>,
              ...rows.map((w) => {
                const mine = shifts.filter((x) => x.worker_id === w.id);
                return (
                  <tr key={w.id}>
                    <td>{w.full_name} <span style={{ fontFamily: 'monospace' }}>{w.code}</span></td>
                    {days.map((d) => <td key={d} className="c">{cellText(mine.find((x) => x.day === d))}</td>)}
                    <td className="num">{n(mine.filter((x) => x.kind !== 'sick' && x.kind !== 'leave').reduce((h, x) => h + worked(x), 0))}</td>
                  </tr>
                );
              }),
              ...(open.length ? [(
                <tr key={`${st.id}-open`}>
                  <td><i>{t.nobodyYetRow}</i></td>
                  {days.map((d) => { const o = open.find((x) => x.day === d); return <td key={d} className="c">{o ? `${hm(o.start_time)}–${hm(o.end_time)}` : ''}</td>; })}
                  <td />
                </tr>
              )] : []),
            ];
          })}
        </tbody>
      </table>
      <p className="foot">{t.printKey} {t.printed(printedAt)}</p>
    </PrintSheet>
  );
}
