import Link from 'next/link';
import type { Session } from '@/lib/session';
import { asUser } from '@/lib/db';
import { scheduleTexts } from '@/lib/schedule-texts';
import { isCurrent, menuFor } from '@/lib/schedule-view';

// The dark bar at the top of every page. Managers: Schedule · Staff · Month end · Inbox · Rules (Patterns is a tab
// inside Staff, Sent messages a tab inside Inbox; the general manager also has All branches). A worker moves between
// her sections with the tabs at the bottom of the screen (WorkerTabs), so her bar has no menu. Password is in the
// small menu under the person's name. The words follow the person's language (LT / EN).
export async function Header({ session, current }: { session: Session; current: string }) {
  // unread Inbox messages for the badge
  const [{ unread }] = await asUser(session.userId, (q) => q("select count(*)::int as unread from notifications where channel = 'inbox' and read_at is null and (to_user = app_user() or to_worker = my_worker())"));
  const t = scheduleTexts(session.lang);
  const items = session.role === 'worker' ? [] : menuFor(session.role, t).map((l) => (l.href === '/inbox' && unread ? { ...l, label: `${l.label} (${unread})` } : l));
  const initials = session.fullName.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <header className="bg-[#15201B] text-white">
      <div className="mx-auto flex min-h-[60px] max-w-[1440px] flex-wrap items-center gap-x-7 gap-y-3 px-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" title="ShiftLex home">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#0B6B5E" /><rect x="7" y="8" width="14" height="3" rx="1.5" fill="#fff" /><rect x="7" y="13" width="9" height="3" rx="1.5" fill="#9FD1C5" /><rect x="7" y="18" width="14" height="3" rx="1.5" fill="#fff" /></svg>
          <span className="text-[17px] font-bold tracking-tight">ShiftLex</span>
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-wrap gap-1">
          {items.map((l) => {
            const here = isCurrent(l.pages, current);
            return (
              <Link key={l.href} href={l.href} aria-current={here ? 'page' : undefined}
                className={`rounded-lg px-3.5 py-2 text-sm ${here ? 'bg-[#2A3832] font-semibold text-white' : 'font-medium text-[#D3DDD8] hover:text-white'}`}>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2.5 text-[13px] text-[#D3DDD8]">
          {/* the person's menu: who is logged in, "How do I…?" and Password */}
          <details className="relative">
            <summary aria-label={t.account} className="flex cursor-pointer list-none items-center gap-2.5 rounded-lg px-1.5 py-1 hover:bg-[#2A3832] [&::-webkit-details-marker]:hidden">
              <span className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#E2F2EE] text-xs font-bold text-[#0A5449]">{initials}</span>
              <span>{session.fullName} · {t.role(session.role, session.branchLetter ?? null)}</span>
              <span aria-hidden="true" className="text-[10px]">▾</span>
            </summary>
            <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-lg border border-[#DCE3DF] bg-white py-1 text-sm text-[#15201B] shadow-lg">
              <Link href="/how" className="block px-3 py-2 font-semibold hover:bg-[#F3F5F4]">{t.howDoI}</Link>
              <Link href="/password" className="block px-3 py-2 font-semibold hover:bg-[#F3F5F4]">{t.password}</Link>
            </div>
          </details>
          <form action="/auth/signout" method="post"><button className="ml-1 text-xs font-semibold text-[#9FD1C5] hover:text-white">{t.logOut}</button></form>
        </div>
      </div>
    </header>
  );
}
