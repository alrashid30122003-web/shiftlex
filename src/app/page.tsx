export const dynamic = 'force-dynamic';

import { getSession } from '@/lib/session';
import { SiteHeader } from '@/components/SiteHeader';
import { CONTACT_EMAIL, homeTexts } from '@/lib/home-texts';
import { RULES, type RuleId } from '@/lib/rules/rules';
import { tryDemo } from './actions';

// The public home page, in Lithuanian by default (?lang=en for English; a logged-in person sees their own language).
// Top bar: only a small "Log in". Hero: "Try the demo" (Manager B, no password) and "The rules"; no label twice.
// Two screenshots from the demo (public/home-schedule[-lt].png, public/home-offer[-lt].png), four steps, three facts, the roles,
// and the page's own footer (the site-wide one is hidden here, so nothing is said twice).
export default async function Home({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const s = await getSession();
  const { lang: asked } = await searchParams;
  const lang = asked === 'lt' || asked === 'en' ? asked : s?.lang === 'en' ? 'en' : 'lt';
  const t = homeTexts(lang);
  const checked = (Object.keys(RULES) as RuleId[]).filter((id) => RULES[id].checked !== false).length;   // R9 is shown on the Rules page but not checked yet

  return (
    <>
      <style>{'body > footer:not(.home-footer) { display: none; }'}</style>
      <SiteHeader session={s} current="/" minimal lang={lang} />
      <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 py-10 sm:px-8 sm:py-14">
        <nav aria-label={t.langLabel} className="mb-6 flex justify-end gap-1">
          {(['lt', 'en'] as const).map((l) => (
            <a key={l} href={`/?lang=${l}`} aria-current={l === lang ? 'true' : undefined}
              className={`min-h-[36px] min-w-[44px] rounded-lg px-2 py-2 text-center text-xs font-bold ${l === lang ? 'bg-[#15201B] text-white' : 'border border-[#C9D3CE] bg-white text-[#4B5A53]'}`}>{l.toUpperCase()}</a>
          ))}
        </nav>
        <h1 className="max-w-[760px] text-[32px] font-bold leading-tight tracking-tight sm:text-[44px]">{t.title}</h1>
        <p className="mt-4 max-w-[680px] text-lg font-semibold text-[#15201B]">{t.tagline}</p>
        <p className="mt-3 max-w-[640px] text-[#4B5A53]">{t.intro}</p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <form action={tryDemo.bind(null, lang)}>
            <button className="rounded-lg bg-[#0B6B5E] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0A5449]">{t.tryDemo}</button>
          </form>
          <a href={`/rules?lang=${lang}`} className="rounded-lg border border-[#C9D3CE] bg-white px-5 py-3 text-sm font-semibold hover:border-[#0B6B5E]">{t.rules}</a>
        </div>
        <p className="mt-2 text-xs text-[#6B7872]">{t.tryHint}</p>

        {/* one picture: the schedule with a red rule warning, next to Eglė's phone with her shift offer */}
        <figure className="mt-10 grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- two fixed screenshots, no resizing needed */}
          <img src={lang === 'lt' ? '/home-schedule-lt.png' : '/home-schedule.png'} alt={t.shotSchedule} width={1280} height={760} className="w-full rounded-xl border border-[#DCE3DF] bg-white shadow-sm" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lang === 'lt' ? '/home-offer-lt.png' : '/home-offer.png'} alt={t.shotPhone} width={390} height={780} className="mx-auto w-[200px] rounded-[22px] border-[6px] border-[#15201B] bg-white shadow-md" />
        </figure>

        <ol className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {t.steps.map(([title, text], i) => (
            <li key={title}>
              <div className="font-mono text-sm text-[#0B6B5E]">0{i + 1}</div>
              <h2 className="mt-1 font-bold">{title}</h2>
              <p className="mt-1 text-sm text-[#4B5A53]">{text}</p>
            </li>
          ))}
        </ol>

        <ul className="mt-12 grid gap-3 sm:grid-cols-3">
          {t.facts(checked).map((f) => {
            const [n, ...rest] = f.split(' ');
            return (
              <li key={f} className="rounded-xl border border-[#DCE3DF] bg-white px-4 py-3">
                <span className="block text-[28px] font-bold leading-none text-[#0B6B5E]">{n}</span>
                <span className="mt-1 block text-sm text-[#4B5A53]">{rest.join(' ')}</span>
              </li>
            );
          })}
        </ul>

        <ul className="mt-12 divide-y divide-[#DCE3DF] border-y border-[#DCE3DF] text-sm">
          {t.roles.map(([who, sees]) => (
            <li key={who} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-3"><span className="font-semibold">{who}</span><span className="text-[#4B5A53] sm:text-right">{sees}</span></li>
          ))}
        </ul>
      </main>
      <footer className="home-footer mt-auto border-t border-[#DCE3DF]">
        <div className="mx-auto flex max-w-[1040px] flex-col gap-1 px-4 py-5 text-xs text-[#6B7872] sm:px-8">
          <span>{t.footerData}</span>
          <span>{t.footerThesis}</span>
          {CONTACT_EMAIL && <span>{t.contact} <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-[#0B6B5E] hover:underline">{CONTACT_EMAIL}</a></span>}
        </div>
      </footer>
    </>
  );
}
