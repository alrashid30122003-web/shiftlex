export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { SectionTabs } from '@/components/SectionTabs';
import { scheduleTexts } from '@/lib/schedule-texts';
import { Help } from '@/components/Help';
import { RuleCards, RuleLine } from '@/components/RuleCard';
import { LawLink } from '@/components/LawLink';
import { plain } from '@/lib/words';
import { longDay, mondayOf } from '@/lib/dates';
import { BREAK_RULES, coverage, patternReport, weekdayName, type BreakRule, type Pattern } from '@/lib/rotation';
import { archivePattern, copyTemplate, saveBranchSettings, savePattern } from './actions';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const n = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));
const short = (t: string) => (t.endsWith(':00') ? t.slice(0, 2) : t);   // 10:00 → 10, 21:30 → 21:30
const ruleKey = (rule: BreakRule) => Object.keys(BREAK_RULES).find((k) => JSON.stringify(BREAK_RULES[k].rule) === JSON.stringify(rule)) ?? 'none';

// A pattern drawn as a small table: one row per week of the cycle, Monday first.
function PatternGrid({ p, perWeek }: { p: Pattern; perWeek?: number[] }) {
  return (
    <table className="w-full table-fixed text-center text-[11px]">
      <thead><tr className="text-[#4B5A53]"><th className="w-14" />{WEEKDAYS.map((d) => <th key={d} className="font-semibold">{weekdayName(d)}</th>)}{perWeek && <th className="w-12">h</th>}</tr></thead>
      <tbody>
        {Array.from({ length: p.weeks }, (_, w) => (
          <tr key={w}>
            <td className="py-0.5 text-left font-semibold text-[#4B5A53]">Week {w + 1}</td>
            {WEEKDAYS.map((d) => {
              const day = p.days[w * 7 + d];
              return <td key={d} className="p-0.5"><div className={`rounded px-0.5 py-1 font-mono ${day ? 'bg-[#E2F2EE] text-[#0A5449]' : 'text-[#9AA59F]'}`}>{day ? `${short(day.start)}–${short(day.end)}` : '–'}</div></td>;
            })}
            {perWeek && <td className="font-mono font-semibold">{n(perWeek[w])}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Patterns of one branch: each restaurant draws its own work patterns, copies examples, and sees the Labour Code check
// before anybody follows them. Manager: own branch. General manager: ?branch=A|B|C.
export default async function PatternsPage({ searchParams }: { searchParams: Promise<{ branch?: string; msg?: string; edit?: string; weeks?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const data = await asUser(s.userId, async (q) => {
    const [branch] = await q('select id, name, break_rule, closed_on_holidays from branches where letter = $1', [letter]);
    if (!branch) return null;
    return {
      branch,
      mine: await q<Pattern & { using: number }>(`select p.id, p.name, p.weeks, p.days, p.anchor::text as anchor,
          (select count(*)::int from workers w where w.pattern_id = p.id and w.status <> 'archived') as using
        from patterns p where p.branch_id = $1 and not p.archived order by p.created_at, p.name`, [branch.id]),
      examples: await q<Pattern>('select id, name, weeks, days, anchor::text as anchor from patterns where branch_id is null order by created_at, name'),
      people: await q("select pattern_id, pattern_week, station from v_workers where branch_id = $1 and status <> 'archived' and pattern_id is not null", [branch.id]),
      today: (await q('select app_today()::text as d'))[0].d as string,
    };
  });
  if (!data) return <p className="p-8">Branch not found.</p>;
  const { branch, mine, examples, people, today } = data;
  const breaks: BreakRule = branch.break_rule;
  const editing = params.edit === 'new' ? null : mine.find((p) => p.id === params.edit);
  const showForm = params.edit === 'new' || !!editing;
  const formWeeks = Math.min(6, Math.max(1, Number(params.weeks) || editing?.weeks || 2));
  const formDays = Array.from({ length: formWeeks * 7 }, (_, i) => editing?.days[i] ?? null);
  const base = `/patterns?branch=${letter}`;
  const input = 'w-full rounded-md border border-[#C9D3CE] px-1 py-1 text-xs';

  return (
    <>
      <Header session={s} current="/patterns" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8">
        <SectionTabs current="patterns" tabs={[{ key: 'staff', href: `/staff?branch=${letter}`, label: scheduleTexts(s.lang).tabStaff }, { key: 'patterns', href: `/patterns?branch=${letter}`, label: scheduleTexts(s.lang).tabPatterns }]} />
        <div className="text-[13px] font-medium text-[#4B5A53]">{branch.name} · every restaurant draws its own schedule</div>
        <div className="mb-5 flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">Work patterns</h1><Help topic="patterns" /></div>
        {s.role === 'gm' && s.branches.length > 1 && (
          <div className="mb-4 flex w-fit gap-1.5 rounded-lg bg-[#EEF1EF] p-1">
            {s.branches.map(({ letter: l }) => <a key={l} href={`/patterns?branch=${l}`} className={`rounded-md px-4 py-2 text-sm font-semibold ${l === letter ? 'bg-[#15201B] text-white' : ''}`}>Branch {l}</a>)}
          </div>
        )}
        {params.msg && <p className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(params.msg)}</p>}

        <p className="mb-4 max-w-[900px] text-sm text-[#4B5A53]">
          A pattern is a cycle of 1–6 weeks. Each day is a day off or a shift with its own times. On the Staff page every worker gets a pattern
          and the week of the cycle they start in — for a pair, the same pattern with one person in week 1 and the partner in week 2.
          Then <b>Generate</b> on the Schedule page fills the weeks. Every pattern is checked against the Labour Code here, before anybody follows it.
        </p>

        <form action={saveBranchSettings} className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[#DCE3DF] bg-white px-4 py-3 text-sm">
          <input type="hidden" name="branch" value={letter} />
          <span className="font-bold">Branch settings</span>
          <label className="flex items-center gap-2">Unpaid breaks
            <select name="breaks" defaultValue={ruleKey(breaks)} className="rounded-md border border-[#C9D3CE] px-2 py-1 text-sm">
              {Object.entries(BREAK_RULES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" name="closed" defaultChecked={branch.closed_on_holidays} /> Closed on public holidays</label>
          <button className="rounded-lg border border-[#0B6B5E] px-3 py-1 text-xs font-semibold text-[#0B6B5E]">Save</button>
          <span className="text-xs text-[#6B7872]">Unpaid breaks are not working time. Hours, law checks and the timesheet are counted without them. (<LawLink article="Art. 122(1)" />)</span>
        </form>

        {showForm && (
          <form action={savePattern} className="mb-5 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4">
            <input type="hidden" name="branch" value={letter} /><input type="hidden" name="id" value={editing?.id ?? ''} /><input type="hidden" name="weeks" value={formWeeks} />
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-semibold">Name<input name="name" required defaultValue={editing?.name ?? ''} placeholder="e.g. Long / short week" className="mt-1 block w-64 rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Week 1 starts on the Monday of<input name="anchor" type="date" defaultValue={editing?.anchor ?? mondayOf(today)} className="mt-1 block rounded-md border border-[#C9D3CE] px-2 py-1.5 text-sm font-normal" /></label>
                <span className="text-xs font-semibold">Weeks in the cycle
                  <span className="mt-1 flex gap-1">{[1, 2, 3, 4, 5, 6].map((w) => <a key={w} href={`${base}&edit=${params.edit}&weeks=${w}`} className={`rounded-md border px-2.5 py-1 text-sm ${w === formWeeks ? 'border-[#0B6B5E] bg-[#0B6B5E] text-white' : 'border-[#C9D3CE]'}`}>{w}</a>)}</span>
                </span>
              </div>
              <a href={base} className="text-sm font-semibold text-[#4B5A53] hover:underline">Cancel</a>
            </div>
            <p className="mt-3 text-xs text-[#4B5A53]">For each day give a start and an end time (an end before the start means the shift ends the next morning). Leave both empty for a day off.</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[760px] table-fixed text-xs">
                <thead><tr className="text-[#4B5A53]"><th className="w-16" />{WEEKDAYS.map((d) => <th key={d} className="pb-1 font-semibold">{weekdayName(d)}</th>)}</tr></thead>
                <tbody>
                  {Array.from({ length: formWeeks }, (_, w) => (
                    <tr key={w}>
                      <td className="font-semibold text-[#4B5A53]">Week {w + 1}</td>
                      {WEEKDAYS.map((d) => {
                        const i = w * 7 + d, day = formDays[i];
                        return (
                          <td key={d} className="p-1">
                            <input type="time" name={`s${i}`} aria-label={`Week ${w + 1} ${weekdayName(d)} start`} defaultValue={day?.start ?? ''} className={input} />
                            <input type="time" name={`e${i}`} aria-label={`Week ${w + 1} ${weekdayName(d)} end`} defaultValue={day?.end ?? ''} className={`${input} mt-1`} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="mt-3 rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">Save pattern</button>
          </form>
        )}

        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Patterns of {branch.name}</h2>
          {!showForm && <a href={`${base}&edit=new&weeks=2`} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white">+ New pattern</a>}
        </div>
        {mine.length === 0 && <p className="mb-4 text-sm text-[#4B5A53]">No patterns yet. Draw one, or copy an example below.</p>}
        <div className="grid gap-4 lg:grid-cols-2">
          {mine.map((p) => {
            const r = patternReport(p, breaks);
            const errors = r.problems.filter((v) => v.level === 'error');
            // stations whose people on this pattern leave days uncovered
            const stations = [...new Set(people.filter((x) => x.pattern_id === p.id).map((x) => x.station as string))];
            const gaps = stations.map((st) => ({ st, days: coverage(p, people.filter((x) => x.pattern_id === p.id && x.station === st).map((x) => x.pattern_week)) }))
              .filter((g) => g.days.some((d) => d.length));
            return (
              <section key={p.id} className={`rounded-xl bg-white p-4 ${errors.length ? 'border-[1.5px] border-[#C2412C]' : 'border border-[#DCE3DF]'}`}>
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-bold">{p.name}</div>
                    <div className="text-xs text-[#4B5A53]">{p.weeks}-week cycle · week 1 from {longDay(p.anchor)} · average {n(r.average)} h a week · {p.using} worker(s)</div>
                  </div>
                  <form className="flex gap-2">
                    <input type="hidden" name="branch" value={letter} />
                    <a href={`${base}&edit=${p.id}`} className="rounded-md border border-[#0B6B5E] px-2.5 py-1 text-xs font-semibold text-[#0B6B5E]">Edit</a>
                    <button formAction={archivePattern.bind(null, p.id)} className="rounded-md px-2 py-1 text-xs font-semibold text-[#8F2414] hover:underline">Archive</button>
                  </form>
                </div>
                <PatternGrid p={p} perWeek={r.perWeek} />
                {r.problems.length === 0
                  ? <p className="mt-2 text-xs font-semibold text-[#1D6B3E]">✓ Follows the law for one person working it: shift length, hours and days off in any 7 days, rest between shifts. <span className="font-normal text-[#6B7872]">Rules R1–R8, R10–R11</span></p>
                  : <RuleCards violations={r.problems} className="mt-2 grid gap-2" />}
                {gaps.map((g) => <p key={g.st} className="mt-1 text-xs text-[#8F2414]">{g.st}: nobody on {g.days.map((d, w) => (d.length ? `week ${w + 1} ${d.join(', ')}` : '')).filter(Boolean).join('; ')} — give a partner the other start week</p>)}
              </section>
            );
          })}
        </div>

        <h2 className="mb-1 mt-8 text-lg font-bold">Examples to copy</h2>
        <p className="mb-3 text-sm text-[#4B5A53]">Shared by every restaurant. Copying makes your own version, which you can change. The check uses this branch’s break setting.</p>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {examples.map((p) => {
            const r = patternReport(p, breaks);
            return (
              <form key={p.id} className="rounded-xl border border-[#DCE3DF] bg-white p-4">
                <input type="hidden" name="branch" value={letter} />
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div><div className="text-sm font-bold">{p.name}</div><div className="text-xs text-[#4B5A53]">{p.weeks}-week cycle · average {n(r.average)} h a week</div></div>
                  <button formAction={copyTemplate.bind(null, p.id)} className="shrink-0 rounded-md border border-[#0B6B5E] px-2.5 py-1 text-xs font-semibold text-[#0B6B5E]">Copy to {branch.name}</button>
                </div>
                <PatternGrid p={p} perWeek={r.perWeek} />
                {r.problems.length === 0
                  ? <p className="mt-2 text-xs text-[#1D6B3E]">✓ Follows the law</p>
                  : <ul className="mt-2 space-y-1">{r.problems.map((v, i) => <li key={i}><RuleLine v={v} /></li>)}</ul>}
              </form>
            );
          })}
        </div>
      </main>
    </>
  );
}
