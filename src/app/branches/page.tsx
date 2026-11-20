export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { Help } from '@/components/Help';
import { Guide } from '@/components/Guide';
import { addRestaurant } from './actions';
import { ActsList } from '@/components/ActsList';
import { loadActs } from '@/lib/acts';
import { W, plain } from '@/lib/words';
import { getClock } from '@/lib/clock';
import { dayLabel, isoWeek, mondayOf, weekDays } from '@/lib/dates';

const when = (t: Date) => new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
const daysLeft = (d: string, today: string) => Math.round((Date.parse(d) - Date.parse(today)) / 86400000);

// General manager only: the restaurants of their own group side by side, what needs attention, what happened lately,
// and a small form to add another restaurant to the group.
export default async function Branches({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const s = await requireRole('gm');
  const { msg } = await searchParams;
  const data = await asUser(s.userId, async (q) => { const clock = await getClock(q); const week = weekDays(mondayOf(clock.today)); return {
    today: clock.today, clock, week,
    branches: await q('select b.id, b.letter, b.name, c.name as company from branches b join companies c on c.id = b.company_id order by b.letter'),
    shifts: await q('select branch, kind, worker_id, day from v_shifts where day between $1 and $2', [week[0], week[6]]),
    workers: await q("select branch, code, full_name, citizenship, permit_expires from v_workers where status = 'active'"),
    covers: await q(`select c.id, c.opened_at, c.gm_at, b.letter, b.letter || '-' || st.code as zone, sh.day, sh.id as open_shift_id,
                       (select o.status from offers o where o.cover_id = c.id order by o.created_at desc limit 1) as last_offer
                     from covers c join shifts sh on sh.id = c.open_shift_id join stations st on st.id = sh.station_id join branches b on b.id = c.branch_id
                     where c.status = 'open' order by sh.day`),
    approvals: await q(`select o.id, o.zone, o.day, w.full_name, w.code, w.branch from offers o join v_workers w on w.id = o.worker_id
                        where o.status = 'awaiting_approval'`),
    deadlines: await q(`select d.kind, d.due, d.about, b.letter from deadlines d join branches b on b.id = d.branch_id
                        where d.done_at is null order by d.due`),
    activity: await q(`select e.id, e.at, e.what, e.actor, e.automatic, b.letter from cover_events e join covers c on c.id = e.cover_id
                       join branches b on b.id = c.branch_id order by e.id desc limit 10`),
    // the hours acts between the companies of the group, newest month first
    acts: await loadActs(q),
  }; });
  const { today, clock, week, branches, shifts, workers, covers, approvals, deadlines, activity, acts } = data;
  const permits = workers.filter((w) => w.citizenship === 'NONEU' && w.permit_expires && daysLeft(w.permit_expires, today) < 122)
    .sort((a, b) => a.permit_expires.localeCompare(b.permit_expires));
  const attention = covers.length + approvals.length + deadlines.length + permits.length;

  return (
    <>
      <Header session={s} current="/branches" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8">
        <Guide role="gm" />
        <div className="text-[13px] font-medium text-[#4B5A53]">{s.groupName} · week {isoWeek(week[0])} · {clock.demo ? 'demo clock' : 'today'} {clock.label}</div>
        <div className="mb-5 flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">All branches</h1><Help topic="branches" /></div>

        {msg && <p className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{msg}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          {branches.map((b) => {
            const sh = shifts.filter((x) => x.branch === b.letter);
            const open = sh.filter((x) => x.worker_id === null).length;
            const sick = sh.filter((x) => x.kind === 'sick').length;
            const lent = sh.filter((x) => x.kind === 'lent').length;
            const staff = workers.filter((w) => w.branch === b.letter).length;
            const todo = covers.filter((c) => c.letter === b.letter).length + deadlines.filter((d) => d.letter === b.letter).length
              + permits.filter((w) => w.branch === b.letter).length;
            return (
              <a key={b.id} href={`/schedule?branch=${b.letter}`} className={`rounded-xl bg-white p-4 hover:shadow-sm ${open ? 'border-[1.5px] border-[#C2412C]' : 'border border-[#DCE3DF]'}`}>
                <div className="flex items-start justify-between"><div><div className="text-base font-bold">{b.name}</div><div className="text-xs text-[#4B5A53]">{b.company} · {staff} staff</div></div>
                  <span className={`rounded-full px-2 py-px text-[11px] font-bold ${open ? 'bg-[#FDECE8] text-[#8F2414]' : sh.length === 0 ? 'bg-[#EEF1EF] text-[#4B5A53]' : 'bg-[#D7EEDF] text-[#1D6B3E]'}`}>{open ? `${open} with nobody yet` : sh.length === 0 ? 'Not planned yet' : 'Every shift has someone'}</span></div>
                <div className="mt-3 grid grid-cols-4 gap-2 text-xs text-[#4B5A53]">
                  <div>Shifts<div className="font-mono text-lg font-semibold text-[#15201B]">{sh.filter((x) => x.worker_id && x.kind !== 'sick').length}</div></div>
                  <div>Nobody yet<div className="font-mono text-lg font-semibold text-[#15201B]">{open}</div></div>
                  <div>Sick<div className="font-mono text-lg font-semibold text-[#15201B]">{sick}</div></div>
                  <div>Borrowed<div className="font-mono text-lg font-semibold text-[#15201B]">{lent}</div></div>
                </div>
                <div className="mt-3 flex justify-between text-xs"><span className="font-semibold text-[#0B6B5E]">Open schedule →</span>{todo > 0 && <span className="font-semibold text-[#7A4B00]">{todo} to do</span>}</div>
              </a>
            );
          })}
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
          <section className="rounded-xl border border-[#DCE3DF] bg-white p-4">
            <div className="flex items-center"><h2 className="font-bold">Needs attention {attention > 0 && <span className="ml-1 rounded-full bg-[#FFF1D6] px-2 py-px text-xs text-[#7A4B00]">{attention}</span>}</h2><Help topic="attention" /></div>
            {attention === 0 && <p className="mt-2 text-sm text-[#1D6B3E]">✓ Nothing waiting. Every shift has someone and no deadline is due.</p>}
            <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
              {covers.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><Tag color="red">Nobody yet</Tag> {c.zone} · {dayLabel(c.day)} · {c.last_offer === 'pending' ? 'offer waiting for an answer' : c.last_offer === 'awaiting_approval' ? 'waiting for lending approval' : 'nobody asked yet'}{c.gm_at ? ' · passed up to you' : ''}</span>
                  <a href={`/schedule?branch=${c.letter}&cover=${c.open_shift_id}`} className="text-xs font-semibold text-[#0B6B5E] hover:underline">{W.findReplacement} →</a>
                </li>
              ))}
              {approvals.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><Tag color="blue">Lending</Tag> {a.full_name} {a.code} → {a.zone} · {dayLabel(a.day)} · Manager {a.branch} to approve</span>
                  <a href={`/schedule?branch=${a.branch}`} className="text-xs font-semibold text-[#0B6B5E] hover:underline">Approve →</a>
                </li>
              ))}
              {deadlines.map((d, i) => (
                <li key={i} className="py-2"><Tag color="amber">{d.kind === 'NP-SD2' ? 'Sodra notice (NP-SD2)' : d.kind === '2-SD' ? 'Sodra notice (2-SD)' : d.kind}</Tag> due {dayLabel(d.due)} ({daysLeft(d.due, today)} d) · {plain(d.about)}</li>
              ))}
              {permits.map((w) => (
                <li key={w.code} className="py-2"><Tag color={daysLeft(w.permit_expires, today) < 31 ? 'red' : 'amber'}>Permit</Tag> {w.full_name} {w.code} · residence permit expires {w.permit_expires} ({daysLeft(w.permit_expires, today)} d) — {daysLeft(w.permit_expires, today) < 31 ? 'urgent' : 'renewal window open'}</li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-[#DCE3DF] bg-white p-4">
            <h2 className="font-bold">Recent activity</h2>
            {activity.length === 0 && <p className="mt-2 text-sm text-[#4B5A53]">Nothing yet this week. Sick reports, offers and automatic steps appear here.</p>}
            <ol className="mt-2 space-y-1.5 text-sm">
              {activity.map((e) => (
                <li key={e.id}><span className="font-mono text-xs text-[#4B5A53]">{when(e.at)} · {e.letter}</span> {e.automatic && <span className="rounded bg-[#EEF1EF] px-1.5 text-[11px] font-semibold text-[#4B5A53]">automatic</span>} {plain(e.what)}</li>
              ))}
            </ol>
          </section>
        </div>
        <section id="acts" className="mt-6 rounded-xl border border-[#DCE3DF] bg-white p-4">
          <h2 className="font-bold">Hours acts between the companies {acts.some((a) => !a.fromConfirmed || !a.toConfirmed) && <span className="ml-1 rounded-full bg-[#FFF1D6] px-2 py-px text-xs text-[#7A4B00]">{acts.filter((a) => !a.fromConfirmed || !a.toConfirmed).length} waiting</span>}</h2>
          <p className="text-xs text-[#4B5A53]">When a worker of one restaurant works a shift in another, the hours go on one act per pair of companies and month. It is made when the lending restaurant closes the month, and both managers confirm it. You can confirm in place of a manager.</p>
          {acts.length === 0 && <p className="mt-2 text-sm text-[#4B5A53]">No acts yet. The first one appears when a restaurant that lent somebody closes its month.</p>}
          <ActsList acts={acts} mayConfirm={() => true} backTo="/branches#acts" showMonth />
        </section>

        <details className="mt-6 rounded-xl border border-[#DCE3DF] bg-white p-4">
          <summary className="cursor-pointer font-bold">+ Add a restaurant</summary>
          <form action={addRestaurant} className="mt-3 flex flex-wrap items-end gap-3 text-sm">
            <label className="flex flex-col gap-1"><span className="font-semibold">Name of the restaurant</span>
              <input name="restaurant" required minLength={2} maxLength={80} className="w-64 rounded-lg border border-[#C9D3CE] px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><span className="font-semibold">Company <span className="font-normal text-[#4B5A53]">(empty = the same company as the first restaurant)</span></span>
              <input name="company" maxLength={120} className="w-64 rounded-lg border border-[#C9D3CE] px-3 py-2" /></label>
            <button className="rounded-lg bg-[#0B6B5E] px-4 py-2 font-semibold text-white hover:bg-[#0A5449]">Add restaurant</button>
          </form>
          <p className="mt-2 text-xs text-[#4B5A53]">It gets the next letter (B, C …). Then you add its stations and workers on the Staff page. A restaurant cannot be removed again.</p>
        </details>
        <p className="mt-4 text-xs text-[#4B5A53]">Only you, the general manager, can see this page.</p>
      </main>
    </>
  );
}

function Tag({ color, children }: { color: 'red' | 'blue' | 'amber'; children: React.ReactNode }) {
  const cls = { red: 'bg-[#FDECE8] text-[#8F2414]', blue: 'bg-[#E8EFFC] text-[#1F4489]', amber: 'bg-[#FFF1D6] text-[#7A4B00]' }[color];
  return <span className={`mr-1 rounded-full px-2 py-px text-[11px] font-bold ${cls}`}>{children}</span>;
}
