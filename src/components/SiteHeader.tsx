// Header of the public pages (home, rules). Logged-in people get a button back to their own page.
// The home page shows only the small "Log in" button (minimal); the Rules page also has Home and The rules.
import Link from 'next/link';
import { homeFor, type Session } from '@/lib/session';
import { homeTexts } from '@/lib/home-texts';

export function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#0B6B5E" /><rect x="7" y="8" width="14" height="3" rx="1.5" fill="#fff" /><rect x="7" y="13" width="9" height="3" rx="1.5" fill="#9FD1C5" /><rect x="7" y="18" width="14" height="3" rx="1.5" fill="#fff" /></svg>
  );
}

export function SiteHeader({ session, current, minimal = false, lang = 'en' }: { session: Session | null; current: '/' | '/rules'; minimal?: boolean; lang?: string }) {
  const t = homeTexts(lang);
  const link = (href: string, label: string) => (
    <Link href={href} aria-current={current === href ? 'page' : undefined}
      className={`rounded-lg px-3 py-2 ${current === href ? 'bg-[#2A3832] font-semibold text-white' : 'font-medium text-[#D3DDD8] hover:text-white'}`}>{label}</Link>
  );
  return (
    <header className="bg-[#15201B] text-white">
      <div className="mx-auto flex min-h-[60px] max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-2 px-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={28} />
          <span className="text-[17px] font-bold tracking-tight">ShiftLex</span>
        </Link>
        <nav aria-label="Main" className="flex flex-1 gap-1 text-sm">
          {!minimal && link('/', t.home)}
          {!minimal && link('/rules', t.rules)}
        </nav>
        <Link href={session ? homeFor(session) : '/login'} className={`rounded-lg font-semibold text-white hover:bg-[#0A5449] ${minimal ? 'border border-[#9FD1C5]/50 px-3 py-1.5 text-xs' : 'bg-[#0B6B5E] px-4 py-2 text-sm'}`}>
          {session ? t.workspace : t.logIn}
        </Link>
      </div>
    </header>
  );
}
