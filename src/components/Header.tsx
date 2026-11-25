import Link from 'next/link';
import { roleLabel, type Session } from '@/lib/session';
import { asUser } from '@/lib/db';
import { texts } from '@/lib/worker-texts';

const links: Record<Session['role'], { href: string; label: string }[]> = {
  worker: [{ href: '/me', label: 'My week' }],
  manager: [{ href: '/schedule', label: 'Schedule' }, { href: '/staff', label: 'Staff' }, { href: '/patterns', label: 'Patterns' }, { href: '/month', label: 'Month end' }, { href: '/sent', label: 'Sent messages' }],
  gm: [{ href: '/branches', label: 'All branches' }, { href: '/schedule', label: 'Schedule' }, { href: '/staff', label: 'Staff' }, { href: '/patterns', label: 'Patterns' }, { href: '/month', label: 'Month end' }, { href: '/sent', label: 'Sent messages' }],
};

export async function Header({ session, current }: { session: Session; current: string }) {
  // unread Inbox messages for the badge
  const [{ unread }] = await asUser(session.userId, (q) => q("select count(*)::int as unread from notifications where channel = 'inbox' and read_at is null and (to_user = app_user() or to_worker = my_worker())"));
  // a worker reads the menu in her own language (src/lib/worker-texts.ts)
  const t = session.role === 'worker' ? texts(session.lang) : null;
  const inbox = t ? t.navInbox : 'Inbox';
  // a worker moves between her sections with the tabs at the bottom of the screen (WorkerTabs), not up here
  const items = t ? [] : [...links[session.role], { href: '/inbox', label: unread ? `${inbox} (${unread})` : inbox }, { href: '/rules', label: 'Rules' }];
  const initials = session.fullName.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <header className="bg-[#15201B] text-white">
      <div className="mx-auto flex min-h-[60px] max-w-[1440px] flex-wrap items-center gap-x-7 gap-y-3 px-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" title="ShiftLex home">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#0B6B5E" /><rect x="7" y="8" width="14" height="3" rx="1.5" fill="#fff" /><rect x="7" y="13" width="9" height="3" rx="1.5" fill="#9FD1C5" /><rect x="7" y="18" width="14" height="3" rx="1.5" fill="#fff" /></svg>
          <span className="text-[17px] font-bold tracking-tight">ShiftLex</span>
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-wrap gap-1">
          {items.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.href.startsWith(current) ? 'page' : undefined}
              className={`rounded-lg px-3.5 py-2 text-sm ${l.href.startsWith(current) ? 'bg-[#2A3832] font-semibold text-white' : 'font-medium text-[#D3DDD8] hover:text-white'}`}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2.5 text-[13px] text-[#D3DDD8]">
          <span className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#E2F2EE] text-xs font-bold text-[#0A5449]">{initials}</span>
          <span>{session.fullName} · {roleLabel(session)}</span>
          <Link href="/password" className="ml-1 text-xs font-semibold text-[#9FD1C5] hover:text-white">Password</Link>
          <form action="/auth/signout" method="post"><button className="ml-1 text-xs font-semibold text-[#9FD1C5] hover:text-white">Log out</button></form>
        </div>
      </div>
    </header>
  );
}
