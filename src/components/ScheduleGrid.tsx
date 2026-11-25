// The weekly grid: one block per station, one row per worker, 7 day cells. Pure display; data comes in as props.
// Cells with a broken rule are red; a worker's broken rules show as chips next to the name (hover for the article).
// A rest day can be clicked to add a shift by hand; a shift to change, move or remove it.
// The row of days and the row "People planned" under it stay at the top of the screen while scrolling (on screens wide
// enough for the whole week). "Compact" shows one line per cell, so a whole restaurant fits on one laptop screen.
import { HOLIDAYS, hm, holidayName } from '@/lib/dates';
import { hours as worked, type Violation } from '@/lib/rules/rules';
import { explain } from '@/lib/rules/messages';
import { plain } from '@/lib/words';
import { shortSpan, type LeaveRow } from '@/lib/leave';
import { scheduleTexts, type ScheduleTexts } from '@/lib/schedule-texts';

export type Shift = { id: string; day: string; start_time: string; end_time: string; kind: string; rate: number; note: string | null; station_id: string; station: string; station_code: string; zone: string; worker_id: string | null; worker: string | null; worker_code: string | null; break_minutes?: number;
  // set by the database when a manager changed the shift after the week was sent to workers
  changed_at?: Date | string | null; changed_by?: string | null };
export type Worker = { id: string; code: string; full_name: string; station_id: string | null; pattern?: string | null; pattern_week?: number; tag?: string; weekName?: string | null };
export type Station = { id: string; code: string; name: string; sort: number; headcount?: number };
// one of this restaurant's people lent to another restaurant on a day: still waiting for their answer, or agreed
export type Lending = { worker_id: string; day: string; to: string; waiting: boolean };
export type Coverage = { day: string; filled: number; needed: number; closed: boolean; short: boolean };

const cellStyle: Record<string, string> = {
  work: 'bg-white border-[#D5DDD9]',
  hol: 'bg-[#E8EFFC] border-[#C4D4F2] text-[#1F4489]',
  sick: 'bg-[#FBF1E3] border-[#EBD3AE] text-[#7A4B00]',
  cover: 'bg-[#E2F2EE] border-[#9FD1C5] text-[#0A5449]',
  open: 'bg-white border-dashed border-[#0B6B5E] text-[#0A5449] border-[1.5px]',
  off: 'border-dashed border-[#D5DDD9] text-[#6B7872]',
  lent: 'bg-[#F3F7FE] border-[#C4D4F2] text-[#1F4489]',
};

// Rolling rules mark every shift in their 7-day window; pair rules (R6, R8) the two shifts; the rest one shift.
export const flags = (v: Violation, day: string) =>
  ['R2', 'R3', 'R5', 'R7'].includes(v.rule) ? day >= v.days[0] && day <= v.days[1] : v.days.includes(day);

export function ScheduleGrid({ stations, workers, shifts, branch, days, today, closed = [], busy = [], busyHref, splits = [], violations = [], moveHref, coverHref, addHref, selected, unavailable = [], wantsExtra = [],
  t = scheduleTexts('en'), dayName = (d) => d, holidayOf = holidayName, compact = false, coverage, lending = [], ruleHref = (key) => `#rule-${key}`, lang = 'en' }: {
  stations: Station[]; workers: Worker[]; shifts: Shift[]; branch: string; days: string[]; today?: string;
  closed?: string[];     // public holidays on which this restaurant is closed
  busy?: { day: string; note: string }[]; busyHref?: (day: string) => string | null;
  splits?: LeaveRow[];   // approved "leave early / come late" of these days
  violations?: Violation[]; moveHref?: (s: Shift) => string | null; coverHref?: (s: Shift) => string;
  addHref?: (workerId: string, day: string) => string | null; selected?: string;
  // days people can't work (approved, or asked and not answered yet), and who would like extra shifts (worker requests)
  unavailable?: { worker_id: string; day: string; status: 'approved' | 'waiting'; reason: string | null }[]; wantsExtra?: string[];
  t?: ScheduleTexts; dayName?: (day: string) => string; holidayOf?: (day: string) => string | null; compact?: boolean;
  coverage?: Coverage[]; lending?: Lending[]; ruleHref?: (key: string) => string; lang?: string;
}) {
  const cantWork = (wid: string, day: string) => unavailable.find((u) => u.worker_id === wid && u.day === day);
  const lentOn = (wid: string, day: string) => lending.find((l) => l.worker_id === wid && l.day === day);
  const problems = (wid: string) => violations.filter((v) => v.worker_id === wid && v.level === 'error');
  const byWorker = (wid: string | null, day: string) => shifts.find((s) => s.worker_id === wid && s.day === day);
  // leave early / come late: the shortened shift, and the row with the remaining hours
  const leftEarly = (shiftId: string) => splits.find((x) => x.shift_id === shiftId);
  const takesOver = (shiftId: string) => splits.find((x) => x.takeover_shift_id === shiftId);
  const span = (s: { start_time: string; end_time: string }) => shortSpan({ start: hm(s.start_time), end: hm(s.end_time) });
  const minutes = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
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
  const rule = usual && [`${counts.size === 1 ? t.everyShift : t.usualShift} ${hm(usual.start_time)}–${hm(usual.end_time)}`,
    usual.break_minutes ? t.unpaidBreak(usual.break_minutes / 60) : t.noBreak, t.paidHours(worked(usual)), counts.size === 1 ? null : t.otherHours].filter(Boolean).join(' · ');
  // what a shift with other hours than the usual one says when the mouse is on it
  const paidTip = (s: Shift) => t.paidTip(`${hm(s.start_time)}–${hm(s.end_time)}`, (s.break_minutes ?? 0) / 60, worked(s));
  const reserves = workers.filter((w) => !w.station_id);
  // sizes: Compact = one line per cell
  const cell = compact ? 'block h-[22px] overflow-hidden text-ellipsis whitespace-nowrap rounded-md border px-1.5 text-[11px] leading-[20px]' : 'block min-h-[52px] rounded-lg border px-2 py-1.5 text-xs';
  const empty = compact ? 'h-[22px]' : 'min-h-[52px]';

  return (
    <div className="overflow-x-auto rounded-xl border border-[#DCE3DF] bg-white p-4 lg:overflow-visible">
      {rule && <p className="mb-2 text-xs font-semibold text-[#4B5A53]">{rule}</p>}
      <div className={`grid min-w-[900px] grid-cols-[200px_repeat(7,minmax(0,1fr))] ${compact ? 'gap-x-1 gap-y-0.5' : 'gap-1.5'}`}>
        {/* the days, and how many people are planned against how many are needed: stays on screen while scrolling */}
        <div className={`sticky top-0 z-20 col-span-8 grid grid-cols-subgrid gap-y-1 border-b border-[#EEF1EF] bg-white ${compact ? 'pb-1 pt-0.5' : 'pb-1.5 pt-1'}`}>
          <div />
          {days.map((d) => {
            const b = busy.find((x) => x.day === d), href = busyHref?.(d);
            const cls = `block rounded-lg px-2 ${compact ? 'py-1' : 'py-1.5'} text-center text-xs font-semibold ${d === today ? 'bg-[#15201B] text-white' : b ? 'bg-[#FFF1D6] text-[#7A4B00]' : HOLIDAYS.has(d) ? 'bg-[#E8EFFC] text-[#1F4489]' : 'bg-[#F3F5F4]'} ${href ? 'hover:ring-1 hover:ring-[#0B6B5E]' : ''}`;
            const label = <>{dayName(d)}{d === today ? t.todayMark : ''}{b ? <span className="block text-[10px] font-bold uppercase tracking-wide">{t.busyMark}</span> : ''}
              {/* a public holiday says which one it is, and whether the restaurant is closed or pays double */}
              {holidayOf(d) && <span className="block text-[10px] font-semibold leading-tight" title={closed.includes(d) ? t.holidayClosedTip : t.holidayPayTip}>
                {closed.includes(d) ? t.closedMark : t.holidayMark}{holidayOf(d)}</span>}</>;
            return href
              ? <a key={d} href={href} title={b ? t.busyTip(b.note) : t.markBusyTip} className={cls}>{label}</a>
              : <div key={d} className={cls}>{label}</div>;
          })}
          {coverage && (
            <>
              <div className="self-center text-xs font-semibold text-[#4B5A53]">{t.coverageLabel}</div>
              {coverage.map((c) => (
                <div key={c.day} title={c.closed ? undefined : t.coverageTip(c.filled, c.needed)}
                  className={`rounded-md py-0.5 text-center text-xs font-bold ${c.closed ? 'text-[#6B7872]' : c.short ? 'bg-[#FFE7CC] text-[#9A4A00]' : 'bg-[#EEF8F1] text-[#1D6B3E]'}`}>
                  {c.closed ? t.closedCell : `${c.filled}/${c.needed}`}
                </div>
              ))}
            </>
          )}
        </div>
        {stations.sort((a, b) => a.sort - b.sort).map((st) => {
          const rows = workers.filter((w) => w.station_id === st.id).sort((a, b) => (a.pattern_week ?? 9) - (b.pattern_week ?? 9) || a.full_name.localeCompare(b.full_name));
          const hasOpen = days.some((d) => openOn(st.id, d));
          const hasSplit = days.some((d) => splitOn(st.id, d));
          return (
            <div key={st.id} className="contents">
              <div className={`col-span-8 flex items-center gap-2 border-t border-[#EEF1EF] font-bold ${compact ? 'pt-px text-[11px] leading-4' : 'mt-2 pt-2 text-sm'}`}>
                {st.name} <span className={`rounded bg-[#15201B] px-1.5 font-mono font-bold text-white ${compact ? 'text-[10px]' : 'py-px text-[11px]'}`}>{branch}-{st.code}</span>
                {(st.headcount ?? 1) > 1 && <span className="text-xs font-normal text-[#4B5A53]">{t.needsADay(st.headcount!)}</span>}
              </div>
              {hasOpen && (
                <>
                  <div className={`self-center font-semibold ${compact ? 'text-xs' : 'text-sm'}`}>{t.nobodyYetRow} <span className="ml-1 font-mono text-xs text-[#4B5A53]">{branch}-{st.code}</span></div>
                  {days.map((d) => {
                    const o = openOn(st.id, d);
                    const cls = `${cell} ${o ? cellStyle.open : 'border-transparent'} ${o && o.id === selected ? 'ring-2 ring-[#0B6B5E]' : ''}`;
                    if (!o) return <div key={d} className={cls} />;
                    const note = plain(o.note) || t.needsReplacement;
                    const body = compact ? <><b>{hm(o.start_time)}–{hm(o.end_time)}</b> {coverHref ? <u>{t.findReplacement}</u> : note}</>
                      : <><b>{hm(o.start_time)}–{hm(o.end_time)}</b><br />{note}{coverHref ? <><br /><u>{t.findReplacement} →</u></> : ''}</>;
                    return coverHref ? <a key={d} href={coverHref(o)} title={note} className={cls}>{body}</a> : <div key={d} title={note} className={cls}>{body}</div>;
                  })}
                </>
              )}
              {hasSplit && (
                <>
                  <div className={`self-center font-semibold ${compact ? 'text-xs' : 'text-sm'}`} title={t.sharedTip}>{t.whosOn(st.name)}</div>
                  {days.map((d) => {
                    const x = splitOn(st.id, d);
                    if (!x) return <div key={d} className={empty} />;
                    // one cell, split in proportion to the hours: who works the first part, who (or nobody) the second
                    const own = shifts.find((s) => s.id === x.shift_id)!, restRow = shifts.find((s) => s.id === x.takeover_shift_id);
                    const rest = x.mode === 'leave' ? { start_time: x.at_time, end_time: x.old_end } : { start_time: x.old_start, end_time: x.at_time };
                    // The part of the person who takes over is as wide as its text needs ("Paulius 2×" stays on one line, at
                    // most about three quarters of the cell); the other part gets the rest and cuts its text off rather than wrapping.
                    // The whole text of a part is shown on hover. Compact: one line per part.
                    const part = `flex ${compact ? 'items-center gap-1' : 'flex-col justify-center'} overflow-hidden px-1 py-px text-[11px] leading-tight`;
                    const line = 'overflow-hidden text-ellipsis whitespace-nowrap';
                    const taker = x.taker_name ?? restRow?.worker?.split(' ')[0];
                    const mine = (
                      <div key="own" title={`${x.worker_name} ${span(own)}`} style={{ flexGrow: minutes(own.end_time) - minutes(own.start_time) }} className={`${part} min-w-0 basis-0 bg-white`}>
                        <b className={line}>{x.worker_name}</b>{!compact && <span className={line}>{span(own)}</span>}
                      </div>
                    );
                    const other = (
                      <div key="rest" style={{ flexGrow: minutes(rest.end_time) - minutes(rest.start_time) }}
                        title={x.takeover === 'none' ? t.oneLessTip(span(rest)) : restRow?.worker_id ? `${taker} ${span(rest)}${restRow.rate >= 2 ? ` · ${t.pay(2)}` : ''}` : t.nobodyYetTip(span(rest))}
                        className={`${part} max-w-[72%] shrink-0 basis-auto ${x.takeover === 'none' ? 'bg-[#EEF1EF] text-[#4B5A53]' : restRow?.worker_id ? 'bg-[#E2F2EE] text-[#0A5449]' : 'bg-[#FFF8EC] text-[#7A4B00]'}`}>
                        {x.takeover === 'none' ? <><span className={line}>{span(rest)}</span>{!compact && <span className={line}>{t.oneLess}</span>}</>
                          : restRow?.worker_id ? <><b className={line}>{taker}{restRow.rate >= 2 ? ' 2×' : ''}</b>{!compact && <span className={line}>{span(rest)}</span>}</>
                          : restRow && coverHref ? <a href={coverHref(restRow)} className="underline"><span className={`${line} block`}>{span(rest)}</span>{!compact && <span className={`${line} block`}>{t.nobodyYet}</span>}</a>
                            : <><span className={line}>{span(rest)}</span>{!compact && <span className={line}>{t.nobodyYet}</span>}</>}
                      </div>
                    );
                    return <div key={d} className={`flex ${empty} divide-x divide-[#C9D3CE] overflow-hidden rounded-lg border border-[#0B6B5E]`}>{x.mode === 'leave' ? [mine, other] : [other, mine]}</div>;
                  })}
                </>
              )}
              {rows.map((w) => {
                const chip = [w.tag ?? (w.pattern ? (w.weekName ? t.weekName(w.weekName) : null) : t.byHand), `${n(hours(w.id))} h`].filter(Boolean).join(' · ');
                return (
                  <div key={w.id} className="contents">
                    <div className={`self-center ${compact ? 'flex min-w-0 items-center gap-1 whitespace-nowrap text-xs' : 'text-sm'}`}>
                      <span className={`font-semibold ${compact ? 'truncate' : ''}`} title={compact ? `${w.full_name} ${w.code}` : undefined}>{w.full_name}</span> <span className="font-mono text-xs text-[#4B5A53]">{w.code}</span>
                      {wantsExtra.includes(w.id) && !compact && <span className="ml-1 whitespace-nowrap rounded-full bg-[#E2F2EE] px-2 py-px text-[11px] font-semibold text-[#0A5449]" title={t.wantsExtraTip}>{t.wantsExtra}</span>}
                      <span className={`${compact ? 'ml-auto' : 'ml-2'} whitespace-nowrap rounded-full bg-[#EEF1EF] px-2 py-px text-[11px] font-semibold text-[#4B5A53]`} title={w.pattern ? t.patternTip(w.pattern) : undefined}>{compact ? `${n(hours(w.id))} h` : chip}</span>
                      {problems(w.id).length > 0 && !compact && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {problems(w.id).map((v) => explain(v, undefined, lang)).filter((e, i, all) => all.findIndex((x) => x.chip === e.chip) === i).map((e) => (
                            <a key={e.key} href={ruleHref(e.key)} title={t.ruleChipTip(e.here)} className="whitespace-nowrap rounded-full bg-[#FDECE8] px-2 py-px text-[11px] font-bold text-[#8F2414] hover:underline">{e.chip}</a>
                          ))}
                        </div>
                      )}
                    </div>
                    {days.map((d) => {
                      const s = byWorker(w.id, d);
                      const handOver = s ? leftEarly(s.id) ?? takesOver(s.id) : undefined;   // this day is in the "Who's on …" row above
                      const lent = lentOn(w.id, d);
                      const kind = !s ? (lent ? 'lent' : 'off') : s.kind === 'sick' ? 'sick' : handOver ? 'work' : s.kind === 'cover' || s.kind === 'lent' ? 'cover' : s.rate > 1 ? 'hol' : 'work';
                      const red = s && s.kind !== 'sick' && problems(w.id).some((v) => flags(v, d));
                      const href = s ? (moveHref ? moveHref(s) : null) : (addHref ? addHref(w.id, d) : null);
                      const cls = `${cell} ${red ? 'border-[1.5px] border-[#C2412C] bg-[#FDECE8] text-[#8F2414]' : cellStyle[kind]} ${s && s.id === selected ? 'ring-2 ring-[#0B6B5E]' : ''} ${href ? 'hover:border-[#0B6B5E]' : ''}`;
                      const cw = cantWork(w.id, d);
                      const cwText = cw && (cw.status === 'approved' ? t.cantWork : t.asksCantWork);
                      const lentText = lent && (lent.waiting ? t.lentWaiting(lent.to) : t.lentTo(lent.to));
                      // one line (Compact) or a few short lines (Detailed); the whole text is in the tooltip
                      const time = s ? `${hm(s.start_time)}–${hm(s.end_time)}` : '';
                      const words = !s ? [lentText ?? (compact && !cw ? '' : t.dayOff)]
                        : s.kind === 'sick' ? [t.sickWord, plain(s.note)] : s.kind === 'leave' ? [t.leaveWord]
                        : leftEarly(s.id) ? [leftEarly(s.id)!.mode === 'leave' ? t.leavesEarly(hm(leftEarly(s.id)!.at_time)) : t.comesLate(hm(leftEarly(s.id)!.at_time))]
                        : takesOver(s.id) ? [takesOver(s.id)!.mode === 'leave' ? t.takesOver(hm(takesOver(s.id)!.at_time)) : t.coversUntil(hm(takesOver(s.id)!.at_time))]
                        : [time, s.rate > 1 ? (compact ? `${s.rate}×` : t.pay(s.rate)) : '', t.kind(s.kind), lentText ?? ''];
                      const all = [...words, cwText ?? ''].filter(Boolean);
                      const body = compact
                        ? <>{s && !handOver && s.kind !== 'sick' && s.kind !== 'leave' ? <b>{all[0]}</b> : all[0]}{all.length > 1 ? ` · ${all.slice(1).join(' · ')}` : ''}</>
                        : !s ? <>{cw ? null : words[0]}{lentText && cw ? <span className="block">{lentText}</span> : null}{cwText && <span className="block text-[11px] font-semibold text-[#4B5A53]" title={cw!.reason ? `“${cw!.reason}”` : undefined}>{cwText}</span>}</>
                        : s.kind === 'sick' ? <><b>{t.sickWord}</b><br />{plain(s.note)}{cwText && <span className="block text-[11px] font-semibold text-[#8F2414]">{cwText}</span>}</>
                        : s.kind === 'leave' ? <><b>{t.leaveWord}</b>{cwText && <span className="block text-[11px] font-semibold text-[#8F2414]">{cwText}</span>}</>
                        : handOver ? <span className="text-[#6B7872]">{words[0]}</span>
                        : <><b title={usual && sameAs(s) !== usualKey ? paidTip(s) : undefined}>{time}</b>{s.rate > 1 ? <span className="block">{t.pay(s.rate)}</span> : ''}{t.kind(s.kind) ? <span className="block">{t.kind(s.kind)}</span> : ''}
                            {lentText && <span className="block">{lentText}</span>}{cwText && <span className="block text-[11px] font-semibold text-[#8F2414]" title={cw!.reason ? `“${cw!.reason}”` : undefined}>{cwText}</span>}</>;
                      const tip = [!s ? (href ? t.addShiftTip : null) : s.kind === 'leave' ? t.takeLeaveTip : handOver ? `${paidTip(s)}${s.rate > 1 ? ` · ${t.pay(s.rate)}` : ''}. ${t.clickToChange}` : href ? t.changeTip : null,
                        compact && all.length ? all.join(' · ') : null].filter(Boolean).join(' — ') || undefined;
                      return href
                        ? <a key={d} href={href} title={tip} className={cls}>{body}</a>
                        : <div key={d} title={tip} className={cls}>{body}</div>;
                    })}
                  </div>
                );
              })}
            </div>
          );
        })}
        {stations.length === 0 && <div className="col-span-8 py-6 text-center text-sm text-[#4B5A53]">{t.noStations}</div>}
        {reserves.length > 0 && (
          <>
            <div className="col-span-8 mt-2 border-t border-[#EEF1EF] pt-2 text-sm font-bold">{t.reserveTitle} <span className="font-normal text-[#4B5A53]">{t.reserveSub}</span></div>
            {reserves.map((w) => (
              <div key={w.id} className="col-span-8 text-sm"><span className="font-semibold">{w.full_name}</span> <span className="font-mono text-xs text-[#4B5A53]">{w.code}</span></div>
            ))}
          </>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#4B5A53]">
        {t.legend.map((x) => <span key={x}>{x}</span>)}{moveHref && <span>{t.legendClick}</span>}
      </div>
    </div>
  );
}
