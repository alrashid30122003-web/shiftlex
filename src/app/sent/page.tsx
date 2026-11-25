export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { SectionTabs } from '@/components/SectionTabs';
import { scheduleTexts } from '@/lib/schedule-texts';
import { plain } from '@/lib/words';
import { fillEglesInbox } from './actions';

type Sent = { o_id: number; o_at: Date; o_deliver: Date | null; o_sent: Date | null; o_error: string | null; o_tries: number; o_channel: 'sms' | 'email'; o_person: string; o_branch: string; o_text: string };
const when = (t: Date) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
const hhmm = (t: Date) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// "Sent messages": every e-mail and text message to the people of the restaurant(s) this person manages — a manager
// sees their own restaurant, the general manager all of them (the database decides: sent_log). Never an address or
// a phone number, only the name. In demo mode the button fills Eglė's Inbox with five example messages.
export default async function SentMessages({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const { msg } = await searchParams;
  const { rows, now, demo } = await asUser(s.userId, async (q) => ({
    rows: await q<Sent>('select * from sent_log()'),
    now: (await q<{ t: Date }>('select app_now() as t'))[0].t,
    demo: Boolean((await q('select demo_now is not null as d from settings'))[0]?.d),
  }));
  const later = (t: Date | null) => t !== null && new Date(t).getTime() > new Date(now).getTime();
  const status = (r: Sent): { text: string; tone: string } =>
    r.o_channel === 'sms'
      ? later(r.o_deliver) ? { text: `waiting until ${hhmm(r.o_deliver!)}`, tone: 'bg-[#FFF1D6] text-[#7A4B00]' } : { text: 'test mode — not really sent', tone: 'bg-[#EEF1EF] text-[#4B5A53]' }
      : r.o_sent ? { text: `sent ${when(r.o_sent)}`, tone: 'bg-[#D7EEDF] text-[#1D6B3E]' }
      : r.o_error ? { text: `${r.o_tries >= 3 ? 'not sent' : 'will try again'}: ${r.o_error.slice(0, 60)}`, tone: 'bg-[#FDECE8] text-[#8F2414]' }
      : later(r.o_deliver) ? { text: `waiting until ${hhmm(r.o_deliver!)}`, tone: 'bg-[#FFF1D6] text-[#7A4B00]' }
      : { text: 'waiting to be sent', tone: 'bg-[#FFF1D6] text-[#7A4B00]' };
  const showBranch = s.role === 'gm';
  const th = 'px-3 py-2 text-left font-semibold';

  return (
    <>
      <Header session={s} current="/sent" />
      <main className="mx-auto w-full max-w-[1100px] px-4 py-7 sm:px-8">
        <SectionTabs current="sent" tabs={[{ key: 'inbox', href: '/inbox', label: scheduleTexts(s.lang).tabInbox }, { key: 'sent', href: '/sent', label: scheduleTexts(s.lang).tabSent }]} />
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">Sent messages</h1>
        <p className="mb-4 text-sm text-[#4B5A53]">
          Every e-mail and text message (SMS) to {s.role === 'gm' ? 'the people of all your restaurants' : 'the people of your restaurant'}, newest first.
          {' '}Text messages are in test mode: they are written down here but not really sent. An e-mail only says that a message is waiting in ShiftLex, never the message itself.
          {' '}At night (22:00–08:00) messages wait until morning, unless they are urgent.
        </p>
        {msg && <p role="status" className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(msg)}</p>}
        {demo && s.demoGroup && (
          <form action={fillEglesInbox} className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-[#C9D3CE] bg-white px-4 py-3 text-sm">
            <span className="text-[#4B5A53]">Demo: give Eglė (B-002) five example messages — an offer, next week sent, a holiday approved, a certificate running out, a Saturday changed.</span>
            <button className="rounded-lg border border-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-[#0B6B5E]">Fill Eglė’s Inbox with 5 example messages</button>
          </form>
        )}
        <div className="overflow-x-auto rounded-xl border border-[#DCE3DF] bg-white">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-[#EEF1EF] text-xs text-[#4B5A53]">
                <th className={th}>Time</th><th className={th}>To</th>{showBranch && <th className={th}>Restaurant</th>}<th className={th}>Channel</th><th className={th}>Text</th><th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = status(r);
                return (
                  <tr key={r.o_id} className="border-b border-[#F3F5F4] align-top">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{when(r.o_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">{r.o_person}</td>
                    {showBranch && <td className="px-3 py-2">{r.o_branch}</td>}
                    <td className="px-3 py-2">{r.o_channel === 'sms' ? 'SMS' : 'E-mail'}</td>
                    <td className="px-3 py-2">{plain(r.o_text)}</td>
                    <td className="px-3 py-2"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${st.tone}`}>{st.text}</span></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={showBranch ? 6 : 5} className="px-3 py-6 text-center text-[#4B5A53]">No e-mails or text messages yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
