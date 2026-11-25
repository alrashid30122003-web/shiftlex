export const dynamic = 'force-dynamic';

import { branchLetterFor, requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { Help } from '@/components/Help';
import { RULE_TEXT } from '@/lib/rules/messages';
import { RuleRef } from '@/components/LawLink';
import { W, pay, plain } from '@/lib/words';
import { dayLabel } from '@/lib/dates';
import { isMonth, loadMonth, monthLabel } from '@/lib/month';
import { closeMonthAction, nextDay } from './actions';
import { ActsList } from '@/components/ActsList';
import { actStatus } from '@/lib/acts';

const when = (t: Date) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
const shift = (month: string, by: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);
const n = (x: number) => (x === 0 ? '' : Number.isInteger(x) ? String(x) : x.toFixed(1));
const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

// Month end for one branch: the timesheet (hours by type, never money), sick days, lent hours, and the Close button.
// Manager: own branch. General manager: ?branch=A|B|C. Any month: ?month=YYYY-MM (default: the current month).
export default async function MonthPage({ searchParams }: { searchParams: Promise<{ branch?: string; month?: string; msg?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const params = await searchParams;
  const letter = branchLetterFor(s, params.branch);
  const { m, demo } = await asUser(s.userId, async (q) => {
    const [now] = await q("select to_char(app_today(), 'YYYY-MM') as month, demo_now is not null as demo from settings");
    return { m: await loadMonth(q, letter, isMonth(params.month) ? params.month : now.month), demo: now.demo as boolean };
  });
  if (!m) return <p className="p-8">Branch not found.</p>;
  const link = (month: string) => `/month?branch=${letter}&month=${month}`;
  const canClose = !m.closed && m.today >= m.to;
  const th = 'px-2 py-2 text-right font-semibold', td = 'px-2 py-1.5 text-right font-mono';

  return (
    <>
      <Header session={s} current="/month" />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[13px] font-medium text-[#4B5A53]">Month end · {m.branch.name}{m.branch.company !== m.branch.name ? ` · ${m.branch.company}` : ''}</div>
            <div className="flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">{monthLabel(m.month)}</h1><Help topic="monthEnd" /></div>
          </div>
          {m.closed
            ? <span className="rounded-full bg-[#D7EEDF] px-3 py-1.5 text-sm font-semibold text-[#1D6B3E]">Closed {when(m.closed.closed_at)} · {m.closed.totals.closedBy}</span>
            : <span className="rounded-full bg-[#EEF1EF] px-3 py-1.5 text-sm font-semibold text-[#4B5A53]">Open · not closed yet</span>}
        </div>

        {params.msg && <p className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(params.msg)}</p>}

        <div className="mb-4 flex flex-wrap items-center gap-3">
          {s.role === 'gm' && s.branches.length > 1 && (
            <div className="flex w-fit gap-1.5 rounded-lg bg-[#EEF1EF] p-1">
              {s.branches.map(({ letter: l }) => <a key={l} href={`/month?branch=${l}&month=${m.month}`} className={`rounded-md px-4 py-2 text-sm font-semibold ${l === letter ? 'bg-[#15201B] text-white' : ''}`}>Branch {l}</a>)}
            </div>
          )}
          <div className="flex gap-1.5 text-sm font-semibold">
            <a href={link(shift(m.month, -1))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">← {monthLabel(shift(m.month, -1))}</a>
            <a href={link(shift(m.month, 1))} className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2">{monthLabel(shift(m.month, 1))} →</a>
          </div>
          {/* the timesheet as a sheet of paper with a Print button; before closing it is marked as a draft */}
          <a href={`/month/print?branch=${letter}&month=${m.month}`} className="ml-auto rounded-lg border border-[#0B6B5E] bg-white px-3 py-2 text-sm font-semibold text-[#0B6B5E]">Print the timesheet / save as PDF</a>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#DCE3DF] bg-white">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-[#EEF1EF] text-xs text-[#4B5A53]">
                <th className="px-4 py-2 text-left font-semibold">Code</th><th className="px-2 py-2 text-left font-semibold">Name</th>
                <th className={th}>Normal hours</th><th className={th}>Double-pay hours (2×)</th><th className={th}>of which at night</th><th className={th}>Hours lent out</th>
                <th className={th}>Sick days paid by employer</th><th className={th}>Sick days paid by Sodra</th><th className={th}>Leave days</th><th className={th}>Missing hours</th>
                <th className={th}>Total hours</th><th className={`${th} pr-4`}>Avg / week</th>
              </tr>
            </thead>
            <tbody>
              {m.rows.map((r) => (
                <tr key={r.worker.id} className="border-b border-[#F3F5F4]">
                  <td className="px-4 py-1.5 font-mono text-xs font-semibold">{r.worker.code}</td>
                  <td className="px-2 py-1.5 font-semibold">{r.worker.full_name}{r.worker.status === 'archived' && <span className="ml-1 text-xs font-normal text-[#6B7872]">archived</span>}</td>
                  <td className={td}>{n(r.normal)}</td>
                  <td className={`${td} text-[#1F4489]`}>{n(r.double)}</td>
                  <td className={td}>{n(r.night)}</td>
                  <td className={`${td} text-[#0A5449]`}>{r.lent ? `${n(r.lent)} → ${r.lentTo.join(', ')}` : ''}</td>
                  <td className={`${td} text-[#7A4B00]`}>{n(r.sickEmployer)}</td>
                  <td className={`${td} text-[#7A4B00]`}>{n(r.sickSodra)}</td>
                  <td className={td}>{n(r.leave)}</td>
                  <td className={`${td} whitespace-nowrap text-[#7A4B00]`}>{[r.unpaid ? `${r.unpaid} unpaid` : '', r.holiday ? `${r.holiday} holiday` : '', r.owed ? `${r.owed} to make up` : ''].filter(Boolean).join(' · ')}</td>
                  <td className={`${td} font-semibold`}>{r.total}</td>
                  <td className={`${td} pr-4 ${r.overAverage ? 'font-bold text-[#8F2414]' : 'text-[#4B5A53]'}`} title={r.overAverage ? `${RULE_TEXT.R4.title}. ${RULE_TEXT.R4.law}` : undefined}>{r.avgWeek}{r.overAverage ? ' · too high' : ''}</td>
                </tr>
              ))}
              {m.rows.length === 0 && <tr><td colSpan={12} className="px-4 py-6 text-center text-[#4B5A53]">No hours yet this month. They appear here as soon as shifts are planned.</td></tr>}
              <tr className="bg-[#F3F5F4] font-semibold">
                <td className="px-4 py-2" /><td className="px-2 py-2">Total</td>
                <td className={td}>{n(m.sum.normal)}</td><td className={td}>{n(m.sum.double)}</td><td className={td}>{n(m.sum.night)}</td><td className={td}>{n(m.sum.lent)}</td>
                <td className={td}>{n(m.sum.sickEmployer)}</td><td className={td}>{n(m.sum.sickSodra)}</td><td className={td}>{n(m.sum.leave)}</td><td className={td}>{n(m.sum.unpaid + m.sum.holiday + m.sum.owed)}</td><td className={td}>{m.sum.total}</td><td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[#4B5A53]">Hours are counted after unpaid breaks and shown by type. There is no money here: payroll works out the pay. Double pay (2×) is for a public holiday, or for a replacement shift someone accepted on their day off. Night hours are those between 22:00 and 06:00; they are paid at least one and a half times. Nobody may average more than 48 hours a week over the month. Missing hours are those someone did not work after leaving early or coming late: unpaid, taken from holiday days, or still to make up this month. <span className="text-[#6B7872]">Labour Code Art. 144, 117, 114(1), 119(3)</span></p>
        {m.rows.some((r) => r.overAverage) && (
          <div className="mt-3 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] px-4 py-3 text-sm">
            <h3 className="font-bold text-[#8F2414]">{RULE_TEXT.R4.title}</h3>
            <p className="mt-1">{RULE_TEXT.R4.law} Over the limit: {m.rows.filter((r) => r.overAverage).map((r) => `${r.worker.full_name} (${r.avgWeek} h a week)`).join(', ')}.</p>
            <p className="mt-2"><span className="font-semibold">What to do: </span>{RULE_TEXT.R4.action}</p>
            <p className="mt-2 text-[11px] text-[#6B7872]"><RuleRef rule="R4" /></p>
          </div>
        )}

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-[#DCE3DF] bg-white p-4">
            <div className="flex items-center"><h2 className="font-bold">Sick days · {W.sodraNotice}</h2><Help topic="deadlines" /></div>
            {m.sick.length === 0 && <p className="mt-1 text-sm text-[#4B5A53]">Nobody was sick this month.</p>}
            <ul className="mt-1 divide-y divide-[#EEF1EF] text-sm">
              {m.sick.map((d) => (
                <li key={d.worker.id + d.day} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span><b>{d.worker.full_name}</b> <span className="font-mono text-xs text-[#4B5A53]">{d.worker.code}</span> · {dayLabel(d.day)} · paid by {d.payer === 'employer' ? 'the employer' : 'Sodra'}</span>
                  <span className="text-[#7A4B00]">notice due {dayLabel(d.due)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-xl border border-[#DCE3DF] bg-white p-4">
            <h2 className="font-bold">Workers lent or borrowed between restaurants</h2>
            {m.lentOut.length + m.lentIn.length === 0 && <p className="mt-1 text-sm text-[#4B5A53]">No hours were lent or borrowed this month.</p>}
            <ul className="mt-1 divide-y divide-[#EEF1EF] text-sm">
              {m.lentOut.map((l) => <li key={'o' + l.code + l.day} className="py-1.5"><b>Lent out</b> · {l.name} <span className="font-mono text-xs text-[#4B5A53]">{l.code}</span> worked {l.hours} h at {pay(l.rate)} in {l.zone} on {dayLabel(l.day)} → goes on the paper between the companies {l.from} → {l.to}</li>)}
              {m.lentIn.map((l) => <li key={'i' + l.code + l.day} className="py-1.5"><b>Borrowed</b> · {l.name} <span className="font-mono text-xs text-[#4B5A53]">{l.code}</span> worked {l.hours} h at {pay(l.rate)} in {l.zone} on {dayLabel(l.day)} (paid by branch {l.from}’s company)</li>)}
            </ul>
          </section>
        </div>

        <section className={`mt-5 rounded-xl bg-white p-4 ${m.closed ? 'border border-[#DCE3DF]' : 'border-[1.5px] border-[#0B6B5E]'}`}>
          {m.closed ? (
            <>
              <h2 className="font-bold">{m.closed.sent_to.includes('@') ? `Documents · sent to ${m.closed.sent_to}` : 'Documents · kept here (no accountant address set yet)'}</h2>
              <p className="text-xs text-[#4B5A53]">Email is in test mode: the sending is recorded, nothing is really emailed. The files are stored and can be downloaded any time.</p>
              <ul className="mt-2 divide-y divide-[#EEF1EF] text-sm">
                {m.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span><b>{d.title}</b> <span className="font-mono text-xs text-[#4B5A53]">{d.filename} · {kb(d.size)}</span></span>
                    <span className="flex gap-2">
                      {d.kind === 'timesheet' && <a href={`/month/print?branch=${letter}&month=${m.month}`} className="rounded-lg border border-[#0B6B5E] px-3 py-1 text-xs font-semibold text-[#0B6B5E]">Print / save as PDF</a>}
                      <a href={`/documents/${d.id}`} className="rounded-lg border border-[#0B6B5E] px-3 py-1 text-xs font-semibold text-[#0B6B5E]">Download</a>
                    </span>
                  </li>
                ))}
                {/* the hours acts for the people this restaurant lent: part of what the accountant gets */}
                {m.acts.filter((a) => a.from.letter === letter).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span><b>Hours act {a.number}: the paper between the two companies</b> <span className="text-xs text-[#4B5A53]">· {a.hours} h lent to {a.to.name} · {actStatus(a)}</span></span>
                    <span className="flex gap-2">
                      <a href={`/acts/${a.id}/print`} className="rounded-lg border border-[#0B6B5E] px-3 py-1 text-xs font-semibold text-[#0B6B5E]">Print / save as PDF</a>
                      <a href={`/acts/${a.id}`} className="rounded-lg border border-[#0B6B5E] px-3 py-1 text-xs font-semibold text-[#0B6B5E]">Download</a>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <form action={closeMonthAction} className="flex flex-wrap items-center justify-between gap-3">
              <input type="hidden" name="branch" value={letter} /><input type="hidden" name="month" value={m.month} />
              <div className="text-sm">
                <div className="font-bold">Close {monthLabel(m.month)}</div>
                <div className="text-[#4B5A53]">Makes the papers for the accountant: the timesheet (PDF), the hours for payroll (Excel), the list of sick-leave notices for Sodra (NP-SD2){m.lentOut.length ? ' and the hours act for lent hours (both managers confirm it afterwards)' : ''}. They are kept here and sent to {m.accountant}. After that, any change to this month is written down as a correction.</div>
                {!canClose && <div className="mt-1 font-semibold text-[#7A4B00]">Can be closed from {dayLabel(m.to)}, the last day of the month. Today is {dayLabel(m.today)}.</div>}
              </div>
              <span className="flex items-center gap-2">
                {demo && s.demoGroup && !canClose && <button formAction={nextDay} className="rounded-lg border border-dashed border-[#C9D3CE] px-3 py-2 text-xs font-semibold">Demo clock +1 day</button>}
                <button disabled={!canClose} className="rounded-lg bg-[#0B6B5E] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Close {monthLabel(m.month)}</button>
              </span>
            </form>
          )}
        </section>

        {m.acts.length > 0 && (
          <section id="acts" className="mt-5 rounded-xl border border-[#DCE3DF] bg-white p-4">
            <h2 className="font-bold">Hours acts between the companies</h2>
            <p className="text-xs text-[#4B5A53]">One act for each restaurant that people were lent to this month. The manager of the restaurant that lent and the manager of the restaurant that received both confirm it here; the PDF shows who has confirmed.</p>
            <ActsList acts={m.acts} mayConfirm={(l) => s.role === 'gm' || l === letter} backTo={`/month?branch=${letter}&month=${m.month}#acts`} />
          </section>
        )}

        {m.documents.length > 0 && !m.closed && (
          <section className="mt-5 rounded-xl border border-[#DCE3DF] bg-white p-4 text-sm">
            <h2 className="font-bold">Documents from other branches</h2>
            {m.documents.map((d) => <div key={d.id} className="mt-1"><a href={`/documents/${d.id}`} className="font-semibold text-[#0B6B5E] hover:underline">{d.title}</a> <span className="font-mono text-xs text-[#4B5A53]">{d.filename}</span></div>)}
          </section>
        )}

        {m.corrections.length > 0 && (
          <section className="mt-5 rounded-xl border border-[#EBD3AE] bg-[#FFF8EC] p-4 text-sm">
            <h2 className="font-bold text-[#7A4B00]">Corrections after closing ({m.corrections.length})</h2>
            <p className="text-xs text-[#7A4B00]">The closed documents are not changed. Tell the accountant about these.</p>
            {m.corrections.map((c) => <div key={c.id} className="mt-1"><span className="font-mono text-xs">{when(c.at)}</span> {plain(c.what)} <span className="text-xs text-[#6B7872]">· {c.actor}</span></div>)}
          </section>
        )}
      </main>
    </>
  );
}
