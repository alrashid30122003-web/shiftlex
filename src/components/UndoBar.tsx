'use client';
// The green bar after archiving: "{name} archived · last day {date} · Undo". It can be closed, and it goes away by
// itself after 10 seconds. Undo is an ordinary form button, so it works like every other button on the page.
import { useEffect, useState } from 'react';

export function UndoBar({ text, undo, branch, seconds = 10, undoLabel = 'Undo', closeLabel = 'Close this message' }: {
  text: string; undo: (form: FormData) => void | Promise<void>; branch: string; seconds?: number; undoLabel?: string; closeLabel?: string;
}) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    // the address keeps no "just archived" mark, so a reload does not show the bar again
    const url = new URL(window.location.href);
    url.searchParams.delete('archived');
    window.history.replaceState(null, '', url);
    const timer = setTimeout(() => setShown(false), seconds * 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  if (!shown) return null;
  return (
    <form action={undo} role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#9FD1C5] bg-[#E2F2EE] px-4 py-2.5 text-sm text-[#0A5449]">
      <input type="hidden" name="branch" value={branch} />
      <span>{text}</span>
      <span aria-hidden="true">·</span>
      <button className="font-semibold underline">{undoLabel}</button>
      <button type="button" onClick={() => setShown(false)} aria-label={closeLabel} title={closeLabel} className="ml-auto rounded px-1.5 text-base font-semibold leading-none hover:bg-[#CDE8E1]">×</button>
    </form>
  );
}
