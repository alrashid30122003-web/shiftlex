export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { Help } from '@/components/Help';
import { UndoBar } from '@/components/UndoBar';
import { getClock } from '@/lib/clock';
import { dayLabel, longDay } from '@/lib/dates';
import { startWeekLabel, type Pattern } from '@/lib/rotation';
import { plain } from '@/lib/words';
import { addStation, addWorker, archiveWorker, changePlace, markSodraSent, setHeadcount, undoArchive } from './actions';
import { AddManagerForm, LoginBox, type LoginInfo } from './LoginBox';

// Residence permit of a non-EU worker: renewal window opens 4 months before expiry, urgent under 1 month.
function permitBadge(expires: string | null) {
  if (!expires) return null;
  const days = Math.floor((Date.parse(expires) - Date.now()) / 86400000);
  const cls = days < 31 ? 'bg-[#FDECE8] text-[#8F2414]' : days < 122 ? 'bg-[#FFF1D6] text-[#7A4B00]' : 'bg-[#EEF1EF] text-[#4B5A53]';
  return <span className={`rounded-full px-2 py-px text-[11px] font-semibold ${cls}`}>permit {expires}{days < 122 ? ` · ${Math.max(days, 0)} d left` : ''}</span>;
}

const input = 'w-full rounded-lg border border-[#C9D3CE] px-3 py-2 text-sm';

// Manager: own branch's people and stations. General manager: ?branch=A|B|C.
export default async function StaffPage({ searchParams }: { searchParams: Promise<{ branch?: string; msg?: string; archive?: string; archived?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const data = await asUser(s.userId, async (q) => {
    const [branch] = await q('select id, name from branches where letter = $1', [letter]);
    if (!branch) return null;
    return {
      branch,
      stations: await q('select id, code, name, headcount from stations where branch_id = $1 order by sort', [branch.id]),
      workers: await q(`select id, code, full_name, station_id, station, zone, pattern_id, pattern, pattern_week, phone, citizenship, permit_expires, status
                        from v_workers where branch_id = $1 order by seq`, [branch.id]),
      patterns: await q<Pattern>('select id, name, weeks, days, anchor::text as anchor from patterns where branch_id = $1 and not archived order by created_at, name', [branch.id]),
      today: (await getClock(q)).today,
      // people who left: their last working day, and the notice Sodra must get (2-SD)
      left: await q<{ id: string; last_day: string | null }>("select id, last_day::text as last_day from workers where branch_id = $1 and status = 'archived'", [branch.id]),
      notices: await q<{ id: string; worker_id: string; due: string; done: boolean }>(
        `select distinct on (worker_id) id, worker_id, due::text as due, done_at is not null as done from deadlines
         where branch_id = $1 and kind = '2-SD' order by worker_id, created_at desc`, [branch.id]),
      // who can log in: the workers' logins, and for the general manager also the managers of this restaurant
      logins: await q<{ user_id: string; worker_id: string | null; role: string; full_name: string; email: string; state: LoginInfo['state']; temp_expires: Date | null }>(
        'select user_id, worker_id, role, full_name, email, state, temp_expires from logins_of($1) order by full_name', [branch.id]),
    };
  });
  if (!data) return <p className="p-8">Branch not found.</p>;
  const { branch, stations, workers, patterns, today, left, notices, logins } = data;
  const until = (t: Date | null) => (t ? new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Vilnius' }) : null);
  const loginInfo = (l: (typeof logins)[number] | undefined): LoginInfo | null => (l ? { userId: l.user_id, email: l.email, state: l.state, until: until(l.temp_expires) } : null);
  const managers = logins.filter((l) => l.role === 'manager');
  const lastDay = (id: string) => left.find((x) => x.id === id)?.last_day ?? null;
  // "long week in even weeks": how a person's place in their pattern is said (falls back to "starts week 2")
  const place = (patternId: string | null, week: number) => startWeekLabel(patterns.find((x) => x.id === patternId), week, today);
  // for a list where the pattern is not chosen yet: the wording all patterns agree on
  const anyPlace = (week: number) => { const all = [...new Set(patterns.map((x) => startWeekLabel(x, week, today)))]; return all.length === 1 ? all[0] : `starts week ${week}`; };
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const maxWeeks = Math.max(1, ...patterns.map((p) => p.weeks));
  const active = workers.filter((w) => w.status !== 'archived');
  const archived = workers.filter((w) => w.status === 'archived');
  const archiving = active.find((w) => w.id === params.archive);          // ?archive=<id>: the confirmation dialog
  const justArchived = archived.find((w) => w.id === params.archived);    // ?archived=<id>: the green bar with Undo

  return (
    <>
      <Header session={s} current="/staff" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8">
        <div className="text-[13px] font-medium text-[#4B5A53]">{branch.name} · {active.length} active · codes are given automatically and never reused</div>
        <div className="mb-5 flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">Staff &amp; stations</h1><Help topic="staff" /></div>
        {s.role === 'gm' && s.branches.length > 1 && (
          <div className="mb-4 flex w-fit gap-1.5 rounded-lg bg-[#EEF1EF] p-1">
            {s.branches.map(({ letter: l }) => <a key={l} href={`/staff?branch=${l}`} className={`rounded-md px-4 py-2 text-sm font-semibold ${l === letter ? 'bg-[#15201B] text-white' : ''}`}>Branch {l}</a>)}
          </div>
        )}
        {params.msg && <p className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(params.msg)}</p>}
        {justArchived && <UndoBar key={justArchived.id} branch={letter} undo={undoArchive.bind(null, justArchived.id)}
          text={`${justArchived.full_name} archived · last day ${lastDay(justArchived.id) ? longDay(lastDay(justArchived.id)!) : 'today'}`} />}

        {archiving && (
          <div className="fixed inset-0 z-30 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="archive-title">
            <a href={`/staff?branch=${letter}`} aria-label="Cancel" className="absolute inset-0 bg-[#15201B]/40" />
            <form action={archiveWorker} className="relative w-full max-w-[480px] rounded-xl border border-[#DCE3DF] bg-white p-5 shadow-xl">
              <input type="hidden" name="branch" value={letter} /><input type="hidden" name="id" value={archiving.id} />
              <h2 id="archive-title" className="text-lg font-bold">Archive {archiving.full_name} <span className="font-mono text-sm font-medium text-[#4B5A53]">{archiving.code}</span>?</h2>
              <p className="mt-1 text-sm text-[#4B5A53]">Use this when someone stops working here. Nothing is deleted, and you can undo it right after.</p>
              {params.msg && <p className="mt-3 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-3 py-2 text-sm text-[#8F2414]">{plain(params.msg)}</p>}
              <label htmlFor="last_day" className="mb-1 mt-4 block text-xs font-semibold">Last working day</label>
              <input id="last_day" name="last_day" type="date" required defaultValue={today} min={today} className={input} />
              <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm">
                <li>Shifts after that date are removed{archiving.station ? <>, so the pair at <b>{archiving.station}</b> needs a new person</> : ''}. Shifts up to that date stay.</li>
                <li>A deadline is added: tell Sodra the job has ended (2-SD notice) by the next working day.</li>
                <li>Past hours and documents are kept, and the code <b>{archiving.code}</b> is never used again.</li>
              </ul>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <a href={`/staff?branch=${letter}`} className="rounded-lg border border-[#C9D3CE] bg-white px-4 py-2 text-sm font-semibold">Cancel</a>
                <button className="rounded-lg bg-[#C2412C] px-4 py-2 text-sm font-semibold text-white">Yes, archive {archiving.full_name}</button>
              </div>
            </form>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="overflow-x-auto rounded-xl border border-[#DCE3DF] bg-white">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-[#EEF1EF] text-left text-xs text-[#4B5A53]">
                <th className="px-4 py-2.5">Code</th><th>Name</th><th>Station · work pattern</th><th className="hidden md:table-cell">Phone</th><th>Citizenship</th><th>Login</th><th></th>
              </tr></thead>
              <tbody>
                {active.map((w) => (
                  <tr key={w.id} className="border-b border-[#F3F5F4]">
                    <td className="whitespace-nowrap px-4 py-2 font-mono text-xs font-semibold">{w.code}</td>
                    <td className="font-semibold">{w.full_name}</td>
                    <td>
                      {w.station ? <>{w.station} <span className="font-mono text-xs text-[#4B5A53]">{w.zone}</span></> : <span className="text-[#6B7872]">reserve</span>}
                      {w.station && <span className="block text-xs text-[#4B5A53]">{w.pattern ? `${w.pattern} · ${place(w.pattern_id, w.pattern_week)}` : 'no pattern — shifts only by hand'}</span>}
                      <details className="align-top">
                        <summary className="cursor-pointer text-xs font-semibold text-[#0B6B5E]">Change</summary>
                        <form action={changePlace} className="mt-1 flex flex-wrap gap-1.5">
                          <input type="hidden" name="branch" value={letter} /><input type="hidden" name="id" value={w.id} />
                          <select name="station_id" aria-label="Station" defaultValue={w.station_id ?? ''} className="rounded-md border border-[#C9D3CE] px-2 py-1 text-xs">
                            <option value="">No station (reserve)</option>
                            {stations.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                          </select>
                          <select name="pattern_id" aria-label="Work pattern" defaultValue={w.pattern_id ?? ''} className="rounded-md border border-[#C9D3CE] px-2 py-1 text-xs">
                            <option value="">No pattern</option>
                            {patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                          <select name="pattern_week" aria-label="Starts in week" defaultValue={w.pattern_week ?? 1} className="rounded-md border border-[#C9D3CE] px-2 py-1 text-xs">
                            {Array.from({ length: maxWeeks }, (_, i) => <option key={i} value={i + 1}>{w.pattern_id ? place(w.pattern_id, i + 1) : anyPlace(i + 1)}</option>)}
                          </select>
                          <button className="rounded-md bg-[#0B6B5E] px-2 py-1 text-xs font-semibold text-white">Save</button>
                        </form>
                      </details>
                    </td>
                    <td className="hidden text-[#4B5A53] md:table-cell">{w.phone ?? '—'}</td>
                    <td>{w.citizenship === 'NONEU' ? <>Non-EU {permitBadge(w.permit_expires)}</> : 'EU'}</td>
                    <td className="py-1.5 pr-2 align-top"><LoginBox key={w.id} name={w.full_name} workerId={w.id} login={loginInfo(logins.find((l) => l.worker_id === w.id))} /></td>
                    <td className="pr-4 text-right">
                      <a href={`/staff/papers?worker=${w.id}`} className="mr-3 text-xs font-semibold text-[#0B6B5E] hover:underline">Papers</a>
                      <a href={`/staff?branch=${letter}&archive=${w.id}`} className="text-xs font-semibold text-[#8F2414] hover:underline">Archive</a>
                    </td>
                  </tr>
                ))}
                {active.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-[#4B5A53]">No workers yet. Add the first one with the form on the right.</td></tr>}
              </tbody>
            </table>
            <details className="group border-t border-[#EEF1EF] px-4 py-3 text-sm">
              <summary className="cursor-pointer list-none font-semibold text-[#0B6B5E] [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">Show archived ({archived.length})</span><span className="hidden group-open:inline">Hide archived ({archived.length})</span>
              </summary>
              {archived.length === 0 && <p className="mt-2 text-[#4B5A53]">Nobody has been archived. People who leave are listed here; their code is never used again.</p>}
              <ul className="mt-1 divide-y divide-[#EEF1EF]">
                {archived.map((w) => {
                  const notice = notices.find((n) => n.worker_id === w.id), last = lastDay(w.id);
                  return (
                    <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[#4B5A53]">
                      <span><span className="font-mono text-xs font-semibold">{w.code}</span> <b className="text-[#15201B]">{w.full_name}</b>{last ? <> · last day {longDay(last)}</> : ''}</span>
                      {notice && (notice.done
                        ? <span className="text-xs text-[#1D6B3E]">✓ Sodra was told the job ended (2-SD)</span>
                        : <form action={markSodraSent.bind(null, notice.id)} className="flex flex-wrap items-center gap-2 text-xs">
                            <input type="hidden" name="branch" value={letter} />
                            <span className="text-[#7A4B00]">Tell Sodra the job has ended (2-SD notice) by {dayLabel(notice.due)}</span>
                            <button className="rounded-md border border-[#C9D3CE] bg-white px-2 py-0.5 font-semibold hover:border-[#0B6B5E]">Mark as sent</button>
                          </form>)}
                    </li>
                  );
                })}
              </ul>
            </details>
          </div>

          <div className="flex flex-col gap-5">
            <form action={addWorker} className="rounded-xl border border-[#DCE3DF] bg-white p-4">
              <h2 className="mb-3 font-bold">Add a worker</h2>
              <input type="hidden" name="branch" value={letter} />
              <label htmlFor="full_name" className="mb-1 block text-xs font-semibold">Full name</label>
              <input id="full_name" name="full_name" required className={`${input} mb-3`} placeholder="e.g. Marta K." />
              <label htmlFor="station_id" className="mb-1 block text-xs font-semibold">Station</label>
              <select id="station_id" name="station_id" className={`${input} mb-3`} defaultValue="">
                <option value="">No station (reserve)</option>
                {stations.map((st) => <option key={st.id} value={st.id}>{st.name} ({letter}-{st.code})</option>)}
              </select>
              <label htmlFor="pattern_id" className="mb-1 block text-xs font-semibold">Work pattern (<a href={`/patterns?branch=${letter}`} className="text-[#0B6B5E] underline">draw or copy one</a>)</label>
              <select id="pattern_id" name="pattern_id" className={`${input} mb-3`} defaultValue={patterns[0]?.id ?? ''}>
                <option value="">No pattern (shifts only by hand)</option>
                {patterns.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.weeks} wk)</option>)}
              </select>
              <label htmlFor="pattern_week" className="mb-1 block text-xs font-semibold">Place in the pattern (a partner takes the other one)</label>
              <select id="pattern_week" name="pattern_week" className={`${input} mb-3`} defaultValue="1">
                {Array.from({ length: maxWeeks }, (_, i) => <option key={i} value={i + 1}>{cap(anyPlace(i + 1))}</option>)}
              </select>
              <label htmlFor="phone" className="mb-1 block text-xs font-semibold">Phone (for SMS)</label>
              <input id="phone" name="phone" className={`${input} mb-3`} placeholder="+370 6…" />
              <label htmlFor="citizenship" className="mb-1 block text-xs font-semibold">Citizenship</label>
              <select id="citizenship" name="citizenship" className={`${input} mb-3`} defaultValue="EU"><option value="EU">EU</option><option value="NONEU">Non-EU</option></select>
              <label htmlFor="permit_expires" className="mb-1 block text-xs font-semibold">Residence permit expires (non-EU only)</label>
              <input id="permit_expires" name="permit_expires" type="date" className={`${input} mb-4`} />
              <button className="w-full rounded-lg bg-[#0B6B5E] py-2.5 text-sm font-semibold text-white">Add worker</button>
            </form>

            {s.role === 'gm' && (
              <div className="rounded-xl border border-[#DCE3DF] bg-white p-4">
                <h2 className="font-bold">Manager of this restaurant</h2>
                <p className="mt-1 text-xs text-[#4B5A53]">A manager plans the schedule and looks after the staff of this restaurant only. You can do all of it yourself, so a manager is not needed.</p>
                <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
                  {managers.map((m) => (
                    <li key={m.user_id} className="py-2"><div className="font-semibold">{m.full_name}</div><LoginBox name={m.full_name} login={loginInfo(m)} /></li>
                  ))}
                  {managers.length === 0 && <li className="py-1 text-[#4B5A53]">No manager yet.</li>}
                </ul>
                <details>
                  <summary className="cursor-pointer text-sm font-semibold text-[#0B6B5E]">+ Add a manager</summary>
                  <AddManagerForm branch={letter} />
                </details>
              </div>
            )}

            <div className="rounded-xl border border-[#DCE3DF] bg-white p-4">
              <h2 className="mb-2 font-bold">Stations</h2>
              <ul className="mb-3 text-sm">
                {stations.map((st) => (
                  <li key={st.id} className="flex items-center justify-between gap-2 py-0.5">
                    <span>{st.name} <span className="font-mono text-xs text-[#4B5A53]">{letter}-{st.code}</span></span>
                    <form action={setHeadcount.bind(null, st.id)} className="flex items-center gap-1 text-xs text-[#4B5A53]">
                      <input type="hidden" name="branch" value={letter} />
                      <input name="headcount" type="number" min={1} max={50} defaultValue={st.headcount} aria-label={`${st.name}: people needed per day`} className="w-12 rounded-md border border-[#C9D3CE] px-1 py-0.5 text-right" />
                      <span>a day</span>
                      <button className="rounded-md border border-[#C9D3CE] px-1.5 py-0.5 font-semibold hover:border-[#0B6B5E]">Save</button>
                    </form>
                  </li>
                ))}
                {stations.length === 0 && <li className="text-[#4B5A53]">No stations yet. Add the first one below, for example “GR” and “Grill”.</li>}
              </ul>
              <form action={addStation} className="flex gap-2">
                <input type="hidden" name="branch" value={letter} />
                <input name="code" aria-label="Station code" maxLength={2} required placeholder="PZ" className={`${input} w-16 uppercase`} />
                <input name="name" aria-label="Station name" required placeholder="Station name" className={input} />
                <button className="rounded-lg border border-[#0B6B5E] px-3 text-sm font-semibold text-[#0B6B5E]">Add</button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
