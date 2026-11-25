'use client';
// "Swap a shift" (phone): my coming shift, a colleague, and one of their coming shifts. Only colleagues who work at the
// same station (or are trained for each other's) are offered, with the day and time of their shifts only.
// Under the choices one sentence says what would change. Send is enabled when all three are chosen.
import { useState } from 'react';
import { texts, type Lang } from '@/lib/worker-texts';
import type { SwapOption } from '@/lib/requests';

type Mine = { id: string; day: string; start: string; end: string; station: string };

export function SwapForm({ lang, mine, options, action }: { lang: Lang; mine: Mine[]; options: SwapOption[]; action: (form: FormData) => void | Promise<void> }) {
  const t = texts(lang);
  const [my, setMy] = useState('');
  const [who, setWho] = useState('');
  const [theirs, setTheirs] = useState('');
  const people = [...new Map(options.map((o) => [o.o_colleague, o.o_name])).entries()];
  const theirShifts = options.filter((o) => o.o_colleague === who);
  const a = mine.find((x) => x.id === my), b = options.find((x) => x.o_shift === theirs);
  const select = 'mt-1 block min-h-[48px] w-full rounded-lg border border-[#C9D3CE] bg-white px-3 text-base';
  if (mine.length === 0) return <p className="mt-2 text-sm text-[#4B5A53]">{t.swapNoMine}</p>;
  if (people.length === 0) return <p className="mt-2 text-sm text-[#4B5A53]">{t.swapNoOne}</p>;

  return (
    <form action={action} className="mt-3 grid gap-3 rounded-xl border-[1.5px] border-[#0B6B5E] bg-[#F4FAF8] p-3">
      <p className="text-xs text-[#4B5A53]">{t.swapHow}</p>
      <label className="text-xs font-semibold">{t.swapMine}
        <select name="mine" required value={my} onChange={(e) => setMy(e.target.value)} className={select}>
          <option value="">{t.swapPick}</option>
          {mine.map((x) => <option key={x.id} value={x.id}>{t.day(x.day)} · {x.start}–{x.end}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold">{t.swapWho}
        <select value={who} onChange={(e) => { setWho(e.target.value); setTheirs(''); }} className={select}>
          <option value="">{t.swapPick}</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {who && (
        <label className="text-xs font-semibold">{t.swapTheirs}
          <select name="theirs" required value={theirs} onChange={(e) => setTheirs(e.target.value)} className={select}>
            <option value="">{t.swapPick}</option>
            {theirShifts.map((o) => <option key={o.o_shift} value={o.o_shift}>{t.day(o.o_day)} · {o.o_start}–{o.o_end}</option>)}
          </select>
        </label>
      )}
      {a && b && <p role="status" className="rounded-lg border border-[#9FD1C5] bg-white px-3 py-2 text-sm font-semibold text-[#0A5449]">{t.swapLine(t.day(a.day), t.day(b.o_day), b.o_name)}</p>}
      <button disabled={!a || !b} className="min-h-[48px] rounded-xl bg-[#0B6B5E] text-sm font-semibold text-white disabled:opacity-40">{t.swapSend}</button>
    </form>
  );
}
