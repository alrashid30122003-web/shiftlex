// The worker's four sections, as a tab bar at the bottom of the phone screen: My week · Requests · Documents · Inbox.
// It stays at the bottom of the screen while the page scrolls (sticky), and at the very end of the page it rests
// above the footer, so it never covers anything. Inbox shows how many messages are new. Online, Netlify's badge gets
// room under the tabs (globals.css), so it never covers a tab either.
import Link from 'next/link';
import { asUser } from '@/lib/db';
import type { Session } from '@/lib/session';
import { texts } from '@/lib/worker-texts';

export type WorkerTab = 'week' | 'requests' | 'documents' | 'inbox';

export async function WorkerTabs({ session, current }: { session: Session; current: WorkerTab }) {
  const t = texts(session.lang);
  const [{ unread }] = await asUser(session.userId, (q) => q<{ unread: number }>(
    "select count(*)::int as unread from notifications where channel = 'inbox' and read_at is null and (to_worker = my_worker() or to_user = app_user())"));
  const tabs: { key: WorkerTab; href: string; label: string }[] = [
    { key: 'week', href: '/me', label: t.navWeek },
    { key: 'requests', href: '/requests', label: t.navRequests },
    { key: 'documents', href: '/papers', label: t.navDocuments },
    { key: 'inbox', href: '/inbox', label: t.navInbox },
  ];
  return (
    <nav aria-label={t.navLabel} className="worker-tabs sticky bottom-0 z-20 mt-4 border-t border-[#DCE3DF] bg-white pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid max-w-[480px] grid-cols-4 gap-1 px-2 py-1.5">
        {tabs.map((tab) => {
          const on = tab.key === current;
          return (
            <li key={tab.key}>
              <Link href={tab.href} aria-current={on ? 'page' : undefined}
                className={`relative flex min-h-[56px] flex-col items-center justify-center rounded-xl px-1 text-center text-[13px] leading-tight ${on ? 'border-[1.5px] border-[#0B6B5E] font-bold text-[#0B6B5E]' : 'font-semibold text-[#4B5A53]'}`}>
                {on && <span aria-hidden="true" className="absolute top-1 h-1 w-8 rounded-full bg-[#0B6B5E]" />}
                <span>{tab.label}</span>
                {tab.key === 'inbox' && unread > 0 && (
                  <span aria-label={t.newCount(unread)} className="absolute right-2 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C2412C] px-1.5 text-[11px] font-bold leading-none text-white">{unread > 99 ? '99+' : unread}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
