export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { SectionTabs } from '@/components/SectionTabs';
import { scheduleTexts } from '@/lib/schedule-texts';
import { sentTexts } from '@/lib/sent-texts';
import { resetDemoState, resetRefusal } from '@/lib/demo-reset';
import { plain } from '@/lib/words';
import { fillEglesInbox, resetDemo } from './actions';

type Sent = { o_id: number; o_at: Date; o_deliver: Date | null; o_sent: Date | null; o_error: string | null; o_tries: number; o_channel: 'sms' | 'email'; o_person: string; o_branch: string; o_text: string };

// "Sent messages": every e-mail and text message to the people of the restaurant(s) this person manages — a manager
// sees their own restaurant, the general manager all of them (the database decides: sent_log). Never an address or
// a phone number, only the name. In demo mode: fill Eglė's Inbox with five example messages, and reset the demo
// (only where nothing of anybody's own would be deleted: src/lib/demo-reset.ts).
export default async function SentMessages({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const s = await requireRole('manager', 'gm');
  const t = sentTexts(s.lang), loc = s.lang === 'lt' ? 'lt-LT' : 'en-GB';
  const when = (x: Date) => new Date(x).toLocaleString(loc, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
  const hhmm = (x: Date) => new Date(x).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
  const { msg } = await searchParams;
  const { rows, now } = await asUser(s.userId, async (q) => ({
    rows: await q<Sent>('select * from sent_log()'),
    now: (await q<{ t: Date }>('select app_now() as t'))[0].t,
  }));
  const reset = await resetDemoState(s.userId);
  const demo = reset.demo && s.demoGroup;
  const refusal = resetRefusal(reset, s.demoGroup, t);
  const later = (x: Date | null) => x !== null && new Date(x).getTime() > new Date(now).getTime();
  const status = (r: Sent): { text: string; tone: string } =>
    r.o_channel === 'sms'
      ? later(r.o_deliver) ? { text: t.stWaitUntil(hhmm(r.o_deliver!)), tone: 'bg-[#FFF1D6] text-[#7A4B00]' } : { text: t.stTest, tone: 'bg-[#EEF1EF] text-[#4B5A53]' }
      : r.o_sent ? { text: t.stSent(when(r.o_sent)), tone: 'bg-[#D7EEDF] text-[#1D6B3E]' }
      : r.o_error ? { text: (r.o_tries >= 3 ? t.stFailed : t.stRetry)(r.o_error.slice(0, 60)), tone: 'bg-[#FDECE8] text-[#8F2414]' }
      : later(r.o_deliver) ? { text: t.stWaitUntil(hhmm(r.o_deliver!)), tone: 'bg-[#FFF1D6] text-[#7A4B00]' }
      : { text: t.stQueued, tone: 'bg-[#FFF1D6] text-[#7A4B00]' };
  const showBranch = s.role === 'gm';
  const th = 'px-3 py-2 text-left font-semibold';

  return (
    <>
      <Header session={s} current="/sent" />
      <main className="mx-auto w-full max-w-[1100px] px-4 py-7 sm:px-8">
        <SectionTabs current="sent" tabs={[{ key: 'inbox', href: '/inbox', label: scheduleTexts(s.lang).tabInbox }, { key: 'sent', href: '/sent', label: scheduleTexts(s.lang).tabSent }]} />
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{t.sentTitle}</h1>
        <p className="mb-4 text-sm text-[#4B5A53]">{t.sentIntro(s.role === 'gm')}</p>
        {msg && <p role="status" className="mb-4 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">{plain(msg)}</p>}
        {demo && (
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            <form action={fillEglesInbox} className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-[#C9D3CE] bg-white px-4 py-3 text-sm">
              <span className="text-[#4B5A53]">{t.fillText}</span>
              <button className="rounded-lg border border-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-[#0B6B5E]">{t.fillButton}</button>
            </form>
            {/* Reset demo: two steps, and only where nothing of anybody's own would be deleted */}
            <div className="rounded-lg border border-dashed border-[#C9D3CE] bg-white px-4 py-3 text-sm">
              <div className="font-semibold">{t.resetTitle}</div>
              <p className="mb-2 text-[#4B5A53]">{t.resetText}</p>
              {refusal ? (
                <>
                  <button disabled className="cursor-not-allowed rounded-lg border border-[#C9D3CE] px-3 py-1.5 text-xs font-semibold text-[#9AA8A1]">{t.resetButton}</button>
                  <p className="mt-1.5 text-xs text-[#7A4B00]">{refusal}</p>
                </>
              ) : (
                <details>
                  <summary className="w-fit cursor-pointer list-none rounded-lg border border-[#C2412C] px-3 py-1.5 text-xs font-semibold text-[#8F2414] [&::-webkit-details-marker]:hidden">{t.resetButton}</summary>
                  <form action={resetDemo} className="mt-2 rounded-lg border border-[#E8B4A8] bg-[#FDF3F0] p-2.5">
                    <p className="mb-2 text-[#8F2414]">{t.resetSure}</p>
                    <button className="rounded-md bg-[#C2412C] px-3 py-1.5 text-xs font-semibold text-white">{t.resetYes}</button>
                  </form>
                </details>
              )}
            </div>
          </div>
        )}
        <div className="overflow-x-auto rounded-xl border border-[#DCE3DF] bg-white">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-[#EEF1EF] text-xs text-[#4B5A53]">
                <th className={th}>{t.colTime}</th><th className={th}>{t.colTo}</th>{showBranch && <th className={th}>{t.colBranch}</th>}<th className={th}>{t.colChannel}</th><th className={th}>{t.colText}</th><th className={th}>{t.colStatus}</th>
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
                    <td className="px-3 py-2">{r.o_channel === 'sms' ? t.sms : t.email}</td>
                    <td className="px-3 py-2">{plain(r.o_text)}</td>
                    <td className="px-3 py-2"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${st.tone}`}>{st.text}</span></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={showBranch ? 6 : 5} className="px-3 py-6 text-center text-[#4B5A53]">{t.noneSent}</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
