export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { asUser } from '@/lib/db';
import { Header } from '@/components/Header';
import { WorkerTabs } from '@/components/WorkerTabs';
import { LANGS, texts } from '@/lib/worker-texts';
import { saveReach } from '../actions';

// "How we reach you" (phone): text messages on/off, e-mail on/off, the language, and when messages wait.
export default async function Reach({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const s = await requireRole('worker');
  const t = texts(s.lang);
  const { saved } = await searchParams;
  const [r] = await asUser(s.userId, (q) => q<{ sms: boolean; email: boolean }>('select notify_sms as sms, notify_email as email from profiles where user_id = app_user()'));
  const row = 'flex min-h-[56px] items-center justify-between gap-3 border-b border-[#EEF1EF] py-2 last:border-0';
  const pair = (name: string, on: boolean) => (
    <span className="flex gap-1.5">
      {[true, false].map((v) => (
        <label key={String(v)} className={`flex min-h-[44px] min-w-[72px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-semibold ${v === on ? 'border-[#0B6B5E] bg-[#E2F2EE] text-[#0A5449]' : 'border-[#C9D3CE] bg-white text-[#4B5A53]'}`}>
          <input type="radio" name={name} value={v ? 'on' : 'off'} defaultChecked={v === on} className="h-4 w-4 accent-[#0B6B5E]" />{v ? t.reachOn : t.reachOff}
        </label>
      ))}
    </span>
  );

  return (
    <>
      <Header session={s} current="/inbox" />
      <main className="mx-auto w-full max-w-[480px] px-4 py-4">
        <Link href="/inbox" className="inline-flex min-h-[40px] items-center text-sm font-semibold text-[#0B6B5E]">← {t.navInbox}</Link>
        <h1 className="mb-3 text-2xl font-bold">{t.reachTitle}</h1>
        {saved && <p role="status" className="mb-3 rounded-xl border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-3 text-sm text-[#0A5449]">{t.reachSaved}</p>}
        <form action={saveReach} className="rounded-2xl border border-[#DCE3DF] bg-white px-4 py-2">
          <div className={row}><span className="text-sm font-semibold">{t.reachSms}</span>{pair('sms', r?.sms ?? true)}</div>
          <div className={row}><span className="text-sm font-semibold">{t.reachEmail}</span>{pair('email', r?.email ?? true)}</div>
          <div className={row}><span className="text-sm font-semibold">{t.languageLabel}</span>
            <span className="flex gap-1.5">
              {LANGS.map((l) => (
                <label key={l.code} className={`flex min-h-[44px] min-w-[56px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-bold ${l.code === s.lang ? 'border-[#0B6B5E] bg-[#E2F2EE] text-[#0A5449]' : 'border-[#C9D3CE] bg-white text-[#4B5A53]'}`}>
                  <input type="radio" name="lang" value={l.code} defaultChecked={l.code === s.lang} className="h-4 w-4 accent-[#0B6B5E]" />{l.label}
                </label>
              ))}
            </span>
          </div>
          <button className="my-3 min-h-[48px] w-full rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white">{t.reachSave}</button>
        </form>
        <p className="mt-3 text-sm text-[#15201B]">{t.reachNight}</p>
        <p className="mt-1 text-xs text-[#4B5A53]">{t.reachAlways}</p>
      </main>
      <WorkerTabs session={s} current="inbox" />
    </>
  );
}
