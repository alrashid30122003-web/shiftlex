export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { Help } from '@/components/Help';
import { plain } from '@/lib/words';
import { markAllRead } from './actions';
import { WorkerTabs } from '@/components/WorkerTabs';
import { texts } from '@/lib/worker-texts';

const when = (t: Date) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// Inbox for everyone (always). Below it two logs: the e-mails ("a message is waiting"), really sent when e-mail is set
// up, and the text messages (SMS), which stay in test mode. The general manager sees those of the whole group.
export default async function Inbox() {
  const s = await requireRole('worker', 'manager', 'gm');
  const { inbox, sms, mails } = await asUser(s.userId, async (q) => ({
    inbox: await q("select * from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker()) order by id desc limit 50"),
    sms: await q("select * from notifications where channel = 'sms' order by id desc limit 50"),
    // the e-mail log names the person, never the address
    mails: await q(`select n.id, n.at, n.deliver_at, n.sent_at, n.send_error, n.tries, coalesce(p.full_name, 'you') as person
                    from notifications n left join profiles p on p.user_id = n.to_user where n.channel = 'email' order by n.id desc limit 50`),
  }));

  return (
    <>
      <Header session={s} current="/inbox" />
      <main className="mx-auto w-full max-w-[720px] px-4 py-6">
        <div className="mb-4 flex items-end justify-between">
          <div className="flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">{s.role === 'worker' ? texts(s.lang).navInbox : 'Inbox'}</h1><Help topic="inbox" /></div>
          {inbox.some((n) => !n.read_at) && <form action={markAllRead}><button className="text-sm font-semibold text-[#0B6B5E]">Mark all read</button></form>}
        </div>
        <ul className="flex flex-col gap-2">
          {inbox.map((n) => (
            <li key={n.id} className={`rounded-xl border bg-white px-4 py-3 ${n.read_at ? 'border-[#DCE3DF]' : 'border-[1.5px] border-[#0B6B5E]'}`}>
              <div className="flex justify-between gap-3 text-xs text-[#4B5A53]"><span>{when(n.at)}</span>{!n.read_at && <span className="font-bold text-[#0B6B5E]">new</span>}</div>
              <div className="font-semibold">{n.link ? <a href={n.link} className="hover:underline">{plain(n.title)}</a> : plain(n.title)}</div>
              {n.body && <div className="text-sm text-[#4B5A53]">{plain(n.body)}</div>}
            </li>
          ))}
          {inbox.length === 0 && <li className="text-sm text-[#4B5A53]">No messages yet. News about your shifts will show up here.</li>}
        </ul>

        <h2 className="mt-8 text-sm font-bold">E-mails {s.role === 'gm' ? '— to everyone in your restaurants' : 'to you'} <span className="font-normal text-[#4B5A53]">· an e-mail only says that a message is waiting in ShiftLex, never the message itself · none in demo mode · at night (22:00–08:00) they wait until 08:00, unless urgent</span></h2>
        <ul className="mt-2 divide-y divide-[#EEF1EF] rounded-xl border border-[#DCE3DF] bg-white text-sm">
          {mails.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-x-2 px-4 py-2">
              <span className="font-mono text-xs text-[#4B5A53]">{when(n.at)}</span><span>to {n.person}</span>
              {n.sent_at ? <span className="rounded bg-[#D7EEDF] px-1.5 text-[11px] font-semibold text-[#1D6B3E]">sent {when(n.sent_at)}</span>
                : n.send_error ? <span className="rounded bg-[#FDECE8] px-1.5 text-[11px] font-semibold text-[#8F2414]" title={n.send_error}>{n.tries >= 3 ? 'not sent' : 'will try again'} · {n.send_error.slice(0, 60)}</span>
                : <span className="rounded bg-[#FFF1D6] px-1.5 text-[11px] font-semibold text-[#7A4B00]">waiting{n.deliver_at && new Date(n.deliver_at).getTime() > new Date(n.at).getTime() ? ` until ${when(n.deliver_at)}` : ''}</span>}
            </li>
          ))}
          {mails.length === 0 && <li className="px-4 py-2 text-[#4B5A53]">No e-mails yet. They are made for people with a login of their own, on the real date.</li>}
        </ul>

        <h2 className="mt-8 text-sm font-bold">Text messages (SMS) {s.role === 'gm' ? '— to everyone in your restaurants' : 'to you'} <span className="font-normal text-[#4B5A53]">· test mode: shown here, not really sent · at night (22:00–08:00) they wait until 08:00, unless urgent</span></h2>
        <ul className="mt-2 divide-y divide-[#EEF1EF] rounded-xl border border-[#DCE3DF] bg-white text-sm">
          {sms.map((n) => (
            <li key={n.id} className="px-4 py-2">
              <span className="font-mono text-xs text-[#4B5A53]">{when(n.deliver_at)} → {n.phone}</span>
              {new Date(n.deliver_at).getTime() > new Date(n.at).getTime() && <span className="ml-2 rounded bg-[#FFF1D6] px-1.5 text-[11px] font-semibold text-[#7A4B00]">waited until morning</span>}
              <div>{plain(n.title)}</div>
            </li>
          ))}
          {sms.length === 0 && <li className="px-4 py-2 text-[#4B5A53]">No text messages yet.</li>}
        </ul>
      </main>
      {s.role === 'worker' && <WorkerTabs session={s} current="inbox" />}
    </>
  );
}
