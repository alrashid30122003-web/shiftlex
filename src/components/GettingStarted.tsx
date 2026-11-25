// "Getting started" on the manager's Schedule page: six steps, each a link to the page where it is done, ticked as
// soon as the restaurant's data says it is done (src/lib/getting-started.ts). "Hide this list" hides it for this login.
import type { GsItem } from '@/lib/getting-started';
import type { ScheduleTexts } from '@/lib/schedule-texts';

export function GettingStarted({ items, t, hide }: { items: GsItem[]; t: ScheduleTexts; hide: () => Promise<void> }) {
  const done = items.filter((x) => x.done).length;
  const next = items.findIndex((x) => !x.done);
  return (
    <section aria-labelledby="gs-title" className="mb-4 rounded-xl border-[1.5px] border-[#0B6B5E] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="gs-title" className="font-bold">{t.gsTitle}</h2>
        <span className="text-sm font-semibold text-[#0A5449]">{t.gsCount(done, items.length)}</span>
        <span aria-hidden="true" className="h-1.5 w-28 overflow-hidden rounded-full bg-[#EEF1EF]"><span className="block h-full bg-[#0B6B5E]" style={{ width: `${(done / items.length) * 100}%` }} /></span>
        <form action={hide} className="ml-auto"><button title={t.gsHideHint} className="text-xs font-semibold text-[#4B5A53] hover:underline">{t.gsHide}</button></form>
      </div>
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {items.map((x, i) => (
          <li key={x.key}>
            <a href={x.href} className={`flex h-full gap-2 rounded-lg border px-3 py-2 text-sm hover:border-[#0B6B5E] ${x.done ? 'border-[#B9DEC6] bg-[#EEF8F1]' : i === next ? 'border-[#0B6B5E] bg-[#E2F2EE]' : 'border-[#DCE3DF] bg-[#F7F9F8]'}`}>
              <span aria-hidden="true" className={`mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${x.done ? 'bg-[#1D6B3E] text-white' : 'border border-[#0B6B5E] text-[#0B6B5E]'}`}>{x.done ? '✓' : i + 1}</span>
              <span className="min-w-0">
                <span className={`block font-semibold ${x.done ? 'text-[#1D6B3E]' : ''}`}>{x.label}{x.done && <span className="sr-only"> ✓</span>}{i === next && <span className="ml-1 text-[11px] font-bold uppercase text-[#0B6B5E]">· {t.gsNext}</span>}</span>
                <span className="block text-xs text-[#4B5A53]">{x.hint}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
