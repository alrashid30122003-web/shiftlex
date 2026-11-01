export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { markAllRead } from './actions';

const when = (t: Date) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// Inbox for everyone (always). Below it the SMS log: test mode, nothing is really sent; the GM sees all SMS.
export default async function Inbox() {
  const s = await requireRole('worker', 'manager', 'gm');
  const { inbox, sms } = await asUser(s.userId, async (q) => ({
    inbox: await q("select * from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker()) order by id desc limit 50"),
    sms: await q("select * from notifications where channel = 'sms' order by id desc limit 50"),
  }));

  return (
    <>
      <Header session={s} current="/inbox" />
      <main className="mx-auto w-full max-w-[720px] px-4 py-6">
        <div className="mb-4 flex items-end justify-between">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">Inbox</h1>
          {inbox.some((n) => !n.read_at) && <form action={markAllRead}><button className="text-sm font-semibold text-[#0B6B5E]">Mark all read</button></form>}
        </div>
        <ul className="flex flex-col gap-2">
          {inbox.map((n) => (
            <li key={n.id} className={`rounded-xl border bg-white px-4 py-3 ${n.read_at ? 'border-[#DCE3DF]' : 'border-[1.5px] border-[#0B6B5E]'}`}>
              <div className="flex justify-between gap-3 text-xs text-[#4B5A53]"><span>{when(n.at)}</span>{!n.read_at && <span className="font-bold text-[#0B6B5E]">new</span>}</div>
              <div className="font-semibold">{n.link ? <a href={n.link} className="hover:underline">{n.title}</a> : n.title}</div>
              {n.body && <div className="text-sm text-[#4B5A53]">{n.body}</div>}
            </li>
          ))}
          {inbox.length === 0 && <li className="text-sm text-[#4B5A53]">No messages.</li>}
        </ul>

        <h2 className="mt-8 text-sm font-bold">SMS {s.role === 'gm' ? '— everyone' : 'to you'} <span className="font-normal text-[#4B5A53]">· test mode: logged here, not really sent · 22:00–08:00 held until 08:00 unless urgent</span></h2>
        <ul className="mt-2 divide-y divide-[#EEF1EF] rounded-xl border border-[#DCE3DF] bg-white text-sm">
          {sms.map((n) => (
            <li key={n.id} className="px-4 py-2">
              <span className="font-mono text-xs text-[#4B5A53]">{when(n.deliver_at)} → {n.phone}</span>
              {new Date(n.deliver_at).getTime() > new Date(n.at).getTime() && <span className="ml-2 rounded bg-[#FFF1D6] px-1.5 text-[11px] font-semibold text-[#7A4B00]">held for quiet hours</span>}
              <div>{n.title}</div>
            </li>
          ))}
          {sms.length === 0 && <li className="px-4 py-2 text-[#4B5A53]">No SMS.</li>}
        </ul>
      </main>
    </>
  );
}
