'use client';
// First visit: three short cards for the person's role. "Got it" closes them and they are not shown again in this
// browser (remembered in the browser's localStorage, not in the database). The manager's texts live in
// src/lib/help.ts; the worker's cards come from src/lib/worker-texts.ts in the worker's language.
import { useSyncExternalStore } from 'react';
import { GUIDE, type GuideRole } from '@/lib/help';
import { texts, type Lang } from '@/lib/worker-texts';

const key = (role: GuideRole) => `shiftlex-guide-${role}`;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
// no access to the browser's storage (private window): do not show the cards at all
const seen = (role: GuideRole) => { try { return window.localStorage.getItem(key(role)) === 'seen'; } catch { return true; } };

export function Guide({ role, lang }: { role: GuideRole; lang?: Lang }) {
  const hidden = useSyncExternalStore(subscribe, () => seen(role), () => true);   // while the page is built on the server: hidden
  if (hidden) return null;
  const close = () => {
    try { window.localStorage.setItem(key(role), 'seen'); } catch { /* nothing to remember it in: it just closes */ }
    listeners.forEach((fn) => fn());
  };
  const t = role === 'worker' ? texts(lang) : null;
  const cards = t ? t.guide : GUIDE[role];
  return (
    <section aria-label="First steps" className="mb-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-bold">{t ? t.guideTitle : 'Welcome — three things to know'}</h2>
        <button type="button" onClick={close} className="min-h-[40px] shrink-0 whitespace-nowrap rounded-lg bg-[#0B6B5E] px-3 py-1.5 text-xs font-semibold text-white">{t ? t.guideGotIt : 'Got it'}</button>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3">
        {cards.map((card, i) => (
          <li key={card.title} className="rounded-lg bg-[#F3F5F4] px-3 py-2.5 text-sm">
            <div className="text-xs font-bold text-[#0B6B5E]">{t ? t.guideOf(i + 1) : `${i + 1} of 3`}</div>
            <div className="font-semibold">{card.title}</div>
            <p className="mt-0.5 text-[#4B5A53]">{card.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
