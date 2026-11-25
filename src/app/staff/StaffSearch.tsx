'use client';
// The search box above the staff list. The list is filtered on the server from the address (?q=…), so typing changes
// the address a moment after the last key; without JavaScript, Enter does the same (it is an ordinary form).
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function StaffSearch({ branch, filter, value, label, hint }: { branch: string; filter: string; value: string; label: string; hint: string }) {
  const router = useRouter();
  const [text, setText] = useState(value);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const go = (q: string) => {
    const p = new URLSearchParams({ branch });
    if (filter !== 'all') p.set('f', filter);
    if (q.trim()) p.set('q', q.trim());
    start(() => router.replace(`/staff?${p}`, { scroll: false }));
  };
  return (
    <form method="get" action="/staff" role="search" className="relative w-full sm:w-80"
      onSubmit={(e) => { e.preventDefault(); go(text); }}>
      <input type="hidden" name="branch" value={branch} />
      {filter !== 'all' && <input type="hidden" name="f" value={filter} />}
      <label htmlFor="staff-search" className="sr-only">{label}</label>
      <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7872]">⌕</span>
      <input id="staff-search" name="q" type="search" value={text} placeholder={hint} autoComplete="off"
        onChange={(e) => { setText(e.target.value); if (timer.current) clearTimeout(timer.current); const v = e.target.value; timer.current = setTimeout(() => go(v), 300); }}
        className={`w-full rounded-lg border border-[#C9D3CE] bg-white py-2 pl-8 pr-3 text-sm ${pending ? 'opacity-70' : ''}`} />
    </form>
  );
}
