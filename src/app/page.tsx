export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { getSession, homeFor } from '@/lib/session';
import { SiteHeader } from '@/components/SiteHeader';

// The public home page: what ShiftLex is, in three short parts. Logged-in people get a button to their own page.
const steps = [
  ['Plan', 'Fill the week from each person’s work pattern and send it to workers 7 days ahead.'],
  ['Check', 'Every change is checked against the Labour Code before it is saved.'],
  ['Replace', 'When someone is sick, the shift is offered to the best colleague who may legally take it.'],
];
const roles = [
  ['Worker', 'own shifts, offers, sick report — on the website, from any phone'],
  ['Branch manager', 'the restaurant’s schedule, staff and replacements'],
  ['General manager', 'all restaurants, and anything that is still not solved'],
];

export default async function Home() {
  const s = await getSession();
  const start = s ? { href: homeFor(s), label: 'Open my workspace' } : { href: '/login', label: 'Try the demo' };

  return (
    <>
      <SiteHeader session={s} current="/" />
      <main className="mx-auto w-full max-w-[880px] flex-1 px-4 py-16 sm:px-8">
        <h1 className="text-[36px] font-bold leading-tight tracking-tight sm:text-[44px]">Restaurant schedules that follow the Labour Code.</h1>
        <p className="mt-4 max-w-[600px] text-lg text-[#4B5A53]">One website for the whole team: managers plan on a computer, staff check shifts on their phone. Nothing to install: it opens in the browser.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href={start.href} className="rounded-lg bg-[#0B6B5E] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0A5449]">{start.label}</Link>
          {!s && <Link href="/signup" className="rounded-lg border-[1.5px] border-[#0B6B5E] bg-white px-5 py-3 text-sm font-semibold text-[#0B6B5E] hover:bg-[#E2F2EE]">Sign up your restaurant</Link>}
          <Link href="/rules" className="rounded-lg border border-[#C9D3CE] bg-white px-5 py-3 text-sm font-semibold hover:border-[#0B6B5E]">The rules</Link>
        </div>

        <ol className="mt-16 grid gap-8 sm:grid-cols-3">
          {steps.map(([title, text], i) => (
            <li key={title}>
              <div className="font-mono text-sm text-[#0B6B5E]">0{i + 1}</div>
              <h2 className="mt-1 font-bold">{title}</h2>
              <p className="mt-1 text-sm text-[#4B5A53]">{text}</p>
            </li>
          ))}
        </ol>

        <ul className="mt-14 divide-y divide-[#DCE3DF] border-y border-[#DCE3DF] text-sm">
          {roles.map(([who, sees]) => (
            <li key={who} className="flex justify-between gap-4 py-3"><span className="font-semibold">{who}</span><span className="text-right text-[#4B5A53]">{sees}</span></li>
          ))}
        </ul>
      </main>
    </>
  );
}
