// The weekly grid: one block per station, one row per worker, 7 day cells. Pure display; data comes in as props.
// Cells with a broken rule are red; a worker's broken rules show as chips next to the name (hover for the article).
// A rest day can be clicked to add a shift by hand; a shift to change, move or remove it.
import { HOLIDAYS, dayLabel, hm, holidayName } from '@/lib/dates';
import { hours as worked, type Violation } from '@/lib/rules/rules';
import { explain } from '@/lib/rules/messages';
import { W, kindWord, pay, plain } from '@/lib/words';
import { shortSpan, type LeaveRow } from '@/lib/leave';

export type Shift = { id: string; day: string; start_time: string; end_time: string; kind: string; rate: number; note: string | null; station_id: string; station: string; station_code: string; zone: string; worker_id: string | null; worker: string | null; worker_code: string | null; break_minutes?: number;
  // set by the database when a manager changed the shift after the week was sent to workers
  changed_at?: Date | string | null; changed_by?: string | null };
export type Worker = { id: string; code: string; full_name: string; station_id: string | null; pattern?: string | null; pattern_week?: number; tag?: string; weekName?: string | null };
export type Station = { id: string; code: string; name: string; sort: number; headcount?: number };

const cellStyle: Record<string, string> = {
  work: 'bg-white border-[#D5DDD9]',
  hol: 'bg-[#E8EFFC] border-[#C4D4F2] text-[#1F4489]',
  sick: 'bg-[#FBF1E3] border-[#EBD3AE] text-[#7A4B00]',
  cover: 'bg-[#E2F2EE] border-[#9FD1C5] text-[#0A5449]',
  open: 'bg-white border-dashed border-[#0B6B5E] text-[#0A5449] border-[1.5px]',
  off: 'border-dashed border-[#D5DDD9] text-[#6B7872]',
};

// Rolling rules mark every shift in their 7-day window; pair rules (R6, R8) the two shifts; the rest one shift.
export const flags = (v: Violation, day: string) =>
  ['R2', 'R3', 'R5', 'R7'].includes(v.rule) ? day >= v.days[0] && day <= v.days[1] : v.days.includes(day);

export function ScheduleGrid({ stations, workers, shifts, branch, days, today, closed = [], busy = [], busyHref, splits = [], violations = [], moveHref, coverHref, addHref, selected, unavailable = [], wantsExtra = [] }: {
  stations: Station[]; workers: Worker[]; shifts: Shift[]; branch: string; days: string[]; today?: string;
  closed?: string[];     // public holidays on which this restaurant is closed
  busy?: { day: string; note: string }[]; busyHref?: (day: string) => string | null;
  splits?: LeaveRow[];   // approved "leave early / come late" of these days
  violations?: Violation[]; moveHref?: (s: Shift) => string | null; coverHref?: (s: Shift) => string;
  addHref?: (workerId: string, day: string) => string | null; selected?: string;
  // days people can't work (approved, or asked and not answered yet), and who would like extra shifts (worker requests)
  unavailable?: { worker_id: string; day: string; status: 'approved' | 'waiting'; reason: string | null }[]; wantsExtra?: string[];
}) {
  const cantWork = (wid: string, day: string) => unavailable.find((u) => u.worker_id === wid && u.day === day);
  const problems = (wid: string) => violations.filter((v) => v.worker_id === wid && v.level === 'error');
  const byWorker = (wid: string | null, day: string) => shifts.find((s) => s.worker_id === wid && s.day === day);
  // leave early / come late: the shortened shift, and the row with the remaining hours
  const leftEarly = (shiftId: string) => splits.find((x) => x.shift_id === shiftId);
  const takesOver = (shiftId: string) => splits.find((x) => x.takeover_shift_id === shiftId);
  const span = (s: { start_time: string; end_time: string }) => shortSpan({ start: hm(s.start_time), end: hm(s.end_time) });
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const splitOn = (stationId: string, day: string) => splits.find((x) => x.day === day && shifts.some((s) => s.id === x.shift_id && s.station_id === stationId));
  // a shift with nobody on it (the remaining hours of a split are shown in the split cell instead)
  const openOn = (stationId: string, day: string) => shifts.find((s) => s.station_id === stationId && s.worker_id === null && s.day === day && !takesOver(s.id));
  // hours worked this week, after unpaid breaks
  const hours = (wid: string) => shifts.filter((s) => s.worker_id === wid && s.kind !== 'sick' && s.kind !== 'leave').reduce((h, s) => h + worked(s), 0);
  const n = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));
  // The shift most people have this week: said ONCE above the grid, so the cells need only show the time.
  const ordinary = shifts.filter((s) => s.worker_id && s.kind === 'planned' && !leftEarly(s.id) && !takesOver(s.id));
  const sameAs = (s: Shift) => `${hm(s.start_time)}–${hm(s.end_time)}|${s.break_minutes ?? 0}`;
  const counts = new Map<string, number>();
  for (const s of ordinary) counts.set(sameAs(s), (counts.get(sameAs(s)) ?? 0) + 1);
  const usualKey = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const usual = ordinary.find((s) => sameAs(s) === usualKey);
  const rule = usual && `${counts.size === 1 ? 'Every shift' : 'Usual shift'} ${hm(usual.start_time)}–${hm(usual.end_time)} · ${usual.break_minutes ? `${n(usual.break_minutes / 60)} h unpaid break` : 'no unpaid break'} · ${n(worked(usual))} paid hours${counts.size === 1 ? '' : ' · a shift with other hours shows them in its cell'}`;
  // what a shift with other hours than the usual one says when the mouse is on it
  const paidTip = (s: Shift) => `${hm(s.start_time)}–${hm(s.end_time)}${s.break_minutes ? `, ${n(s.break_minutes / 60)} h unpaid break` : ''}: ${n(worked(s))} paid hours`;
  const reserves = workers.filter((w) => !w.station_id);

  return (
    <div className="overflow-x-auto rounded-xl border border-[#DCE3DF] bg-white p-4">
      {rule && <p className="mb-2 text-xs font-semibold text-[#4B5A53]">{rule}</p>}
      <div className="grid min-w-[980px] grid-cols-[220px_repeat(7,minmax(0,1fr))] gap-1.5">
        <div />
        {days.map((d) => {
          const b = busy.find((x) => x.day === d), href = busyHref?.(d);
          const cls = `block rounded-lg px-2 py-1.5 text-center text-xs font-semibold ${d === today ? 'bg-[#15201B] text-white' : b ? 'bg-[#FFF1D6] text-[#7A4B00]' : HOLIDAYS.has(d) ? 'bg-[#E8EFFC] text-[#1F4489]' : 'bg-[#F3F5F4]'} ${href ? 'hover:ring-1 hover:ring-[#0B6B5E]' : ''}`;
          const label = <>{dayLabel(d)}{d === today ? ' · today' : ''}{b ? <span className="block text-[10px] font-bold uppercase tracking-wide">busy day</span> : ''}
            {/* a public holiday says which one it is, and whether the restaurant is closed or pays double */}
            {holidayName(d) && <span className="block text-[10px] font-semibold leading-tight" title={closed.includes(d)
              ? 'A public holiday (Labour Code Art. 123). This restaurant is closed on public holidays: see the Patterns page.'
              : 'A public holiday (Labour Code Art. 123). Work on this day is paid double (Art. 144).'}>
              {closed.includes(d) ? 'Closed · ' : 'Holiday · '}{holidayName(d)}</span>}</>;
          return href
            ? <a key={d} href={href} title={b ? `Busy day${b.note ? `: ${b.note}` : ''} — click to change` : 'Mark this day as busy (more people needed)'} className={cls}>{label}</a>
            : <div key={d} className={cls}>{label}</div>;
        })}
        {stations.sort((a, b) => a.sort - b.sort).map((st) => {
          const rows = workers.filter((w) => w.station_id === st.id).sort((a, b) => (a.pattern_week ?? 9) - (b.pattern_week ?? 9) || a.full_name.localeCompare(b.full_name));
          const hasOpen = days.some((d) => openOn(st.id, d));
          const hasSplit = days.some((d) => splitOn(st.id, d));
          return (
            <div key={st.id} className="contents">
              <div className="col-span-8 mt-2 flex items-center gap-2 border-t border-[#EEF1EF] pt-2 text-sm font-bold">
                {st.name} <span className="rounded bg-[#15201B] px-1.5 py-px font-mono text-[11px] font-bold text-white">{branch}-{st.code}</span>
                {(st.headcount ?? 1) > 1 && <span className="text-xs font-normal text-[#4B5A53]">needs {st.headcount} a day</span>}
              </div>
              {hasOpen && (
                <>
                  <div className="self-center text-sm font-semibold">Nobody yet <span className="ml-1 font-mono text-xs text-[#4B5A53]">{branch}-{st.code}</span></div>
                  {days.map((d) => {
                    const o = openOn(st.id, d);
                    const cls = `block min-h-[52px] rounded-lg border px-2 py-1.5 text-xs ${o ? cellStyle.open : 'border-transparent'} ${o && o.id === selected ? 'ring-2 ring-[#0B6B5E]' : ''}`;
                    if (!o) return <div key={d} className={cls} />;
                    const body = <><b>{hm(o.start_time)}–{hm(o.end_time)}</b><br />{plain(o.note) || 'needs a replacement'}{coverHref ? <><br /><u>{W.findReplacement} →</u></> : ''}</>;
                    return coverHref ? <a key={d} href={coverHref(o)} className={cls}>{body}</a> : <div key={d} className={cls}>{body}</div>;
                  })}
                </>
              )}
              {hasSplit && (
                <>
                  <div className="self-center text-sm font-semibold" title="A day that two people share: who is there first, and who takes over">Who’s on {st.name.toLowerCase()}</div>
                  {days.map((d) => {
                    const x = splitOn(st.id, d);
                    if (!x) return <div key={d} className="min-h-[52px]" />;
                    // one cell, split in proportion to the hours: who works the first part, who (or nobody) the second
                    const own = shifts.find((s) => s.id === x.shift_id)!, restRow = shifts.find((s) => s.id === x.takeover_shift_id);
                    const rest = x.mode === 'leave' ? { start_time: x.at_time, end_time: x.old_end } : { start_time: x.old_start, end_time: x.at_time };
                    // The part of the person who takes over is as wide as its text needs ("Paulius 2×" stays on one line, at
                    // most about three quarters of the cell); the other part gets the rest and cuts its text off rather than wrapping.
                    // The whole text of a part is shown on hover.
                    const part = 'flex flex-col justify-center overflow-hidden px-1 py-1 text-[11px] leading-tight';
                    const line = 'overflow-hidden text-ellipsis whitespace-nowrap';
                    const taker = x.taker_name ?? restRow?.worker?.split(' ')[0];
                    const mine = (
                      <div key="own" title={`${x.worker_name} ${span(own)}`} style={{ flexGrow: minutes(own.end_time) - minutes(own.start_time) }} className={`${part} min-w-0 basis-0 bg-white`}>
                        <b className={line}>{x.worker_name}</b><span className={line}>{span(own)}</span>
                      </div>
                    );
                    const other = (
                      <div key="rest" style={{ flexGrow: minutes(rest.end_time) - minutes(rest.start_time) }}
                        title={x.takeover === 'none' ? `${span(rest)}: one person less (approved)` : restRow?.worker_id ? `${taker} ${span(rest)}${restRow.rate >= 2 ? ` · ${W.doublePay}` : ''}` : `${span(rest)}: nobody yet`}
                        className={`${part} max-w-[72%] shrink-0 basis-auto ${x.takeover === 'none' ? 'bg-[#EEF1EF] text-[#4B5A53]' : restRow?.worker_id ? 'bg-[#E2F2EE] text-[#0A5449]' : 'bg-[#FFF8EC] text-[#7A4B00]'}`}>
                        {x.takeover === 'none' ? <><span className={line}>{span(rest)}</span><span className={line}>one person less</span></>
                          : restRow?.worker_id ? <><b className={line}>{taker}{restRow.rate >= 2 ? ' 2×' : ''}</b><span className={line}>{span(rest)}</span></>
                          : restRow && coverHref ? <a href={coverHref(restRow)} className="underline"><span className={`${line} block`}>{span(rest)}</span><span className={`${line} block`}>nobody yet</span></a>
                            : <><span className={line}>{span(rest)}</span><span className={line}>nobody yet</span></>}
                      </div>
                    );
                    return <div key={d} className="flex min-h-[52px] divide-x divide-[#C9D3CE] overflow-hidden rounded-lg border border-[#0B6B5E]">{x.mode === 'leave' ? [mine, other] : [other, mine]}</div>;
                  })}
                </>
              )}
              {rows.map((w) => (
                <div key={w.id} className="contents">
                  <div className="self-center text-sm">
                    <span className="font-semibold">{w.full_name}</span> <span className="font-mono text-xs text-[#4B5A53]">{w.code}</span>
                    {wantsExtra.includes(w.id) && <span className="ml-1 whitespace-nowrap rounded-full bg-[#E2F2EE] px-2 py-px text-[11px] font-semibold text-[#0A5449]" title="Asked for extra shifts (Requests)">wants extra shifts</span>}
                    <span className="ml-2 whitespace-nowrap rounded-full bg-[#EEF1EF] px-2 py-px text-[11px] font-semibold text-[#4B5A53]" title={w.pattern ? `Work pattern: ${w.pattern}` : undefined}>{[w.tag ?? (w.pattern ? w.weekName : 'by hand'), `${n(hours(w.id))} h`].filter(Boolean).join(' · ')}</span>
                    {problems(w.id).length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {problems(w.id).map((v) => explain(v)).filter((e, i, all) => all.findIndex((x) => x.chip === e.chip) === i).map((e) => (
                          <a key={e.key} href={`#rule-${e.key}`} title={`${e.here} Click to see what to do.`} className="whitespace-nowrap rounded-full bg-[#FDECE8] px-2 py-px text-[11px] font-bold text-[#8F2414] hover:underline">{e.chip}</a>
                        ))}
                      </div>
                    )}
                  </div>
                  {days.map((d) => {
                    const s = byWorker(w.id, d);
                    const handOver = s ? leftEarly(s.id) ?? takesOver(s.id) : undefined;   // this day is in the "Who's on …" row above
                    const kind = !s ? 'off' : s.kind === 'sick' ? 'sick' : handOver ? 'work' : s.kind === 'cover' || s.kind === 'lent' ? 'cover' : s.rate > 1 ? 'hol' : 'work';
                    const red = s && s.kind !== 'sick' && problems(w.id).some((v) => flags(v, d));
                    const href = s ? (moveHref ? moveHref(s) : null) : (addHref ? addHref(w.id, d) : null);
                    const cls = `block min-h-[52px] rounded-lg border px-2 py-1.5 text-xs ${red ? 'border-[1.5px] border-[#C2412C] bg-[#FDECE8] text-[#8F2414]' : cellStyle[kind]} ${s && s.id === selected ? 'ring-2 ring-[#0B6B5E]' : ''} ${href ? 'hover:border-[#0B6B5E]' : ''}`;
                    const cw = cantWork(w.id, d);
                    // can't work (a request): on a day off it says so; on a planned shift it is a warning to the planner
                    const cwLine = cw && <span className={`block text-[11px] font-semibold ${s ? 'text-[#8F2414]' : 'text-[#4B5A53]'}`} title={cw.reason ? `“${cw.reason}”` : undefined}>{cw.status === 'approved' ? 'can’t work' : 'asks: can’t work'}</span>;
                    const body0 = !s ? 'day off' : s.kind === 'sick' ? <><b>sick</b><br />{plain(s.note)}</> : s.kind === 'leave' ? <b>leave</b>
                      : leftEarly(s.id) ? <span className="text-[#6B7872]">{leftEarly(s.id)!.mode === 'leave' ? 'leaves early' : 'comes late'} {hm(leftEarly(s.id)!.at_time)}</span>
                      : takesOver(s.id) ? <span className="text-[#6B7872]">{takesOver(s.id)!.mode === 'leave' ? 'takes over' : 'covers until'} {hm(takesOver(s.id)!.at_time)}</span>
                      : <><b title={usual && sameAs(s) !== usualKey ? paidTip(s) : undefined}>{hm(s.start_time)}–{hm(s.end_time)}</b>{s.rate > 1 ? <span className="block">{pay(s.rate)}</span> : ''}{kindWord(s.kind) ? <span className="block">{kindWord(s.kind)}</span> : ''}</>;
                    const body = cw ? <>{!s ? null : body0}{cwLine}</> : body0;
                    return href
                      ? <a key={d} href={href} title={!s ? 'Add a shift on this day' : s.kind === 'leave' ? 'Take the leave away' : handOver ? `${paidTip(s)}${s.rate > 1 ? ` · ${pay(s.rate)}` : ''}. Click to change, move or remove this shift` : 'Change, move or remove this shift'} className={cls}>{body}</a>
                      : <div key={d} title={s && handOver ? `${paidTip(s)}${s.rate > 1 ? ` · ${pay(s.rate)}` : ''}` : undefined} className={cls}>{body}</div>;
                  })}
                </div>
              ))}
            </div>
          );
        })}
        {stations.length === 0 && <div className="col-span-8 py-6 text-center text-sm text-[#4B5A53]">No stations yet. Add stations and workers on the Staff page, then come back to plan the week.</div>}
        {reserves.length > 0 && (
          <>
            <div className="col-span-8 mt-2 border-t border-[#EEF1EF] pt-2 text-sm font-bold">Not on a station yet <span className="font-normal text-[#4B5A53]">· reserve, no shifts from a pattern</span></div>
            {reserves.map((w) => (
              <div key={w.id} className="col-span-8 text-sm"><span className="font-semibold">{w.full_name}</span> <span className="font-mono text-xs text-[#4B5A53]">{w.code}</span></div>
            ))}
          </>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#4B5A53]">
        <span>Shifts come from each person’s work pattern (Patterns page)</span>
        <span>Blue = public holiday, {W.doublePay}</span><span>Orange = sick</span><span>Amber day = busy day, more people needed</span><span>Dashed green = {W.nobodyYet}</span><span>Red = a law problem — click it to see the fix</span>{moveHref && <span>Click a shift to change it, a day off to add one</span>}
      </div>
    </div>
  );
}
