// LT / EN at the top of every worker page. The choice is saved with the login (profiles.lang), not in the browser,
// so the worker sees her language on any phone after logging in. The manager's Staff page passes its own button (`act`).
import { LANGS, type Lang } from '@/lib/worker-texts';
import { setLang } from '@/app/me/actions';

export function LangSwitch({ lang, back, label, act = setLang, className = 'mb-2 justify-end' }: {
  lang: Lang; back: string; label: string; act?: (lang: string, back: string) => Promise<void>; className?: string;
}) {
  return (
    <form className={`flex items-center gap-1 ${className}`} aria-label={label}>
      {LANGS.map((l) => (
        <button key={l.code} formAction={act.bind(null, l.code, back)} aria-pressed={l.code === lang}
          className={`min-h-[36px] min-w-[44px] rounded-lg px-2 text-xs font-bold ${l.code === lang ? 'bg-[#15201B] text-white' : 'border border-[#C9D3CE] bg-white text-[#4B5A53]'}`}>
          {l.label}
        </button>
      ))}
    </form>
  );
}
