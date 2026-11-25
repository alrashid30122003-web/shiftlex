export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { requireRole, type Session } from '@/lib/session';
import { asUser, type Row } from '@/lib/db';
import { Header } from '@/components/Header';
import { SectionTabs } from '@/components/SectionTabs';
import { scheduleTexts } from '@/lib/schedule-texts';
import { sentTexts } from '@/lib/sent-texts';
import { Help } from '@/components/Help';
import { LangSwitch } from '@/components/LangSwitch';
import { WorkerTabs } from '@/components/WorkerTabs';
import { plain } from '@/lib/words';
import { texts, type Texts } from '@/lib/worker-texts';
import { actOnNotice, answerOfferInInbox, answerSwapInInbox, markAllRead } from './actions';

const time = (t: Date) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });
const isoDay = (t: Date) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Vilnius' });
const when = (t: Date, lang: string = 'en') => new Date(t).toLocaleString(lang === 'lt' ? 'lt-LT' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' });

// Inbox. A WORKER gets one list, newest first, unread in bold, and every message has exactly one action done right
// there (offer → Accept / Decline with the answer deadline; schedule sent or changed → Acknowledged; request answered
// → See my week; document expiring → Upload new one; anything else → OK). After it: "You … at …".
// A MANAGER keeps the plain list; the e-mails and text messages to their people are on "Sent messages".
export default async function Inbox({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const s = await requireRole('worker', 'manager', 'gm');
  const { msg } = await searchParams;
  return s.role === 'worker' ? <WorkerInbox s={s} msg={msg} /> : <ManagerInbox s={s} />;
}

async function WorkerInbox({ s, msg }: { s: Session; msg?: string }) {
  const t = texts(s.lang);
  const { rows, offers, swaps, today, reach } = await asUser(s.userId, async (q) => {
    const rows = await q("select id, at, title, body, link, kind, ref_id, read_at, acted, acted_at from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker()) order by id desc limit 100");
    return {
      rows,
      // the offers the messages are about (a worker reads her own offers)
      offers: await q('select id, status, expires_at, answered_at from offers where id = any($1::uuid[])', [rows.filter((r) => r.kind === 'offer' && r.ref_id).map((r) => r.ref_id)]),
      // a colleague's question to swap: the request made in the same moment as the message
      swaps: await q("select id, created_at, status from swap_requests where colleague_id = my_worker()"),
      today: (await q<{ d: string }>('select app_today()::text as d'))[0].d,
      reach: (await q<{ sms: boolean; email: boolean }>('select notify_sms as sms, notify_email as email from profiles where user_id = app_user()'))[0] ?? { sms: true, email: true },
    };
  });
  const at = (d: Date) => (isoDay(d) === today ? time(d) : `${time(d)} · ${t.day(isoDay(d))}`);
  const btn = 'flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-semibold';

  return (
    <>
      <Header session={s} current="/inbox" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <LangSwitch lang={s.lang} back="/inbox" label={t.languageLabel} />
        <div className="mb-3 flex items-end justify-between gap-2">
          <h1 className="text-2xl font-bold">{t.navInbox}</h1>
          {rows.some((n) => !n.read_at) && <form action={markAllRead}><button className="min-h-[40px] text-sm font-semibold text-[#0B6B5E]">{t.markAll}</button></form>}
        </div>
        {msg && <p role="status" className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{plain(msg)}</p>}
        <ul className="flex flex-col gap-2">
          {rows.map((n) => (
            <li key={n.id} id={`n-${n.id}`} className={`scroll-mt-4 rounded-xl border bg-white px-4 py-3 ${n.read_at ? 'border-[#DCE3DF]' : 'border-[#DCE3DF] border-l-4 border-l-[#0B6B5E]'}`}>
              <div className="text-xs text-[#4B5A53]">{when(n.at, s.lang)}</div>
              <div className={n.read_at ? 'font-medium' : 'font-bold'}>{plain(n.title)}</div>
              {n.body && <div className="text-sm text-[#4B5A53]">{plain(n.body)}</div>}
              <div className="mt-2"><Action n={n} t={t} at={at} offers={offers} swaps={swaps} btn={btn} /></div>
            </li>
          ))}
          {rows.length === 0 && <li className="rounded-xl border border-dashed border-[#C9D3CE] bg-white px-4 py-6 text-center text-sm text-[#4B5A53]">{t.inboxEmpty(reach.sms, reach.email)}</li>}
        </ul>
        <p className="mt-6 text-center"><Link href="/inbox/reach" className="inline-flex min-h-[40px] items-center text-sm text-[#4B5A53] underline">{t.reachLink}</Link></p>
      </main>
      <WorkerTabs session={s} current="inbox" />
    </>
  );
}

// The one action of a message, or what was done with it.
function Action({ n, t, at, offers, swaps, btn }: { n: Row; t: Texts; at: (d: Date) => string; offers: Row[]; swaps: Row[]; btn: string }) {
  if (n.acted_at) return <p className="text-sm font-semibold text-[#1D6B3E]">✓ {t.did(n.acted, at(n.acted_at))}</p>;
  if (n.kind === 'offer') {
    const o = offers.find((x) => x.id === n.ref_id);
    if (!o) return null;                                     // an older offer message: answered on My week
    if (o.status === 'accepted' || o.status === 'declined') return <p className="text-sm font-semibold text-[#1D6B3E]">✓ {t.did(o.status, at(o.answered_at ?? n.at))}</p>;
    if (o.status !== 'pending') return <p className="text-sm text-[#6B7872]">{t.offerGone}</p>;
    return (
      <>
        <p className="mb-1.5 text-xs font-semibold text-[#0B6B5E]">{t.answerBy(at(o.expires_at))}</p>
        <div className="grid grid-cols-2 gap-2">
          <form action={answerOfferInInbox.bind(null, n.id, o.id, true)}><button className={`${btn} bg-[#0B6B5E] text-white`}>{t.accept}</button></form>
          <form action={answerOfferInInbox.bind(null, n.id, o.id, false)}><button className={`${btn} border-[1.5px] border-[#0B6B5E] bg-white text-[#0B6B5E]`}>{t.decline}</button></form>
        </div>
        <p className="mt-1.5 text-center text-xs text-[#0A5449]">{t.sayingNo}</p>
      </>
    );
  }
  if (n.kind === 'question') {
    const r = swaps.find((x) => new Date(x.created_at).getTime() === new Date(n.at).getTime());
    if (!r || r.status !== 'asked') return <p className="text-sm text-[#6B7872]">{t.questionGone}</p>;
    return (
      <div className="grid grid-cols-2 gap-2">
        <form action={answerSwapInInbox.bind(null, n.id, r.id, true)}><button className={`${btn} bg-[#0B6B5E] text-white`}>{t.accept}</button></form>
        <form action={answerSwapInInbox.bind(null, n.id, r.id, false)}><button className={`${btn} border-[1.5px] border-[#0B6B5E] bg-white text-[#0B6B5E]`}>{t.decline}</button></form>
      </div>
    );
  }
  const one = n.kind === 'schedule' ? (['acknowledged', t.aAcknowledge] as const) : n.kind === 'answer' ? (['week', t.aSeeWeek] as const)
    : n.kind === 'document' ? (['upload', t.aUpload] as const) : (['ok', t.aOk] as const);
  return (
    <form action={actOnNotice.bind(null, n.id, one[0])}>
      <button className={`${btn} ${one[0] === 'ok' ? 'border border-[#C9D3CE] bg-white text-[#15201B]' : 'border-[1.5px] border-[#0B6B5E] bg-white text-[#0B6B5E]'}`}>{one[1]}</button>
    </form>
  );
}

async function ManagerInbox({ s }: { s: Session }) {
  const m = sentTexts(s.lang);
  const inbox = await asUser(s.userId, (q) => q("select * from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker()) order by id desc limit 50"));
  return (
    <>
      <Header session={s} current="/inbox" />
      <main className="mx-auto w-full max-w-[720px] px-4 py-6">
        <SectionTabs current="inbox" tabs={[{ key: 'inbox', href: '/inbox', label: scheduleTexts(s.lang).tabInbox }, { key: 'sent', href: '/sent', label: scheduleTexts(s.lang).tabSent }]} />
        <div className="mb-4 flex items-end justify-between">
          <div className="flex items-center"><h1 className="text-[28px] font-bold leading-tight tracking-tight">{m.inboxTitle}</h1><Help topic="inbox" /></div>
          {inbox.some((n) => !n.read_at) && <form action={markAllRead}><button className="text-sm font-semibold text-[#0B6B5E]">{m.markAll}</button></form>}
        </div>
        <ul className="flex flex-col gap-2">
          {inbox.map((n) => (
            <li key={n.id} className={`rounded-xl border bg-white px-4 py-3 ${n.read_at ? 'border-[#DCE3DF]' : 'border-[1.5px] border-[#0B6B5E]'}`}>
              <div className="flex justify-between gap-3 text-xs text-[#4B5A53]"><span>{when(n.at, s.lang)}</span>{!n.read_at && <span className="font-bold text-[#0B6B5E]">{m.isNew}</span>}</div>
              <div className="font-semibold">{n.link ? <a href={n.link} className="hover:underline">{plain(n.title)}</a> : plain(n.title)}</div>
              {n.body && <div className="text-sm text-[#4B5A53]">{plain(n.body)}</div>}
            </li>
          ))}
          {inbox.length === 0 && <li className="text-sm text-[#4B5A53]">{m.inboxNone}</li>}
        </ul>
        <p className="mt-6 text-sm text-[#4B5A53]">{m.inboxSent} <Link href="/sent" className="font-semibold text-[#0B6B5E] hover:underline">{m.inboxSentLink}</Link>.</p>
      </main>
    </>
  );
}
