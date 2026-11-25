// The small "?" next to a panel title. A click opens two or three sentences: what the panel is for and the one thing
// to do there; another click closes it. The texts live in src/lib/help.ts. (A plain <details>: no script needed.)
import { HELP, type HelpTopic } from '@/lib/help';
import { CARD_FOR_TOPIC } from '@/lib/how-texts';

export function Help({ topic, align = 'left' }: { topic: HelpTopic; align?: 'left' | 'right' }) {
  const h = HELP[topic];
  return (
    <details className="relative ml-2 inline-block align-middle text-left">
      <summary aria-label={`What is “${h.title}”?`} title="What is this?"
        className="flex h-5 w-5 cursor-pointer list-none items-center justify-center rounded-full border border-[#9AA8A1] bg-white text-[11px] font-bold leading-none text-[#4B5A53] hover:border-[#0B6B5E] hover:text-[#0B6B5E] [&::-webkit-details-marker]:hidden">?</summary>
      <div role="note" className={`absolute top-7 z-20 w-72 max-w-[80vw] rounded-lg border border-[#C9D3CE] bg-white p-3 text-[13px] font-normal leading-snug tracking-normal text-[#15201B] shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}>
        <div className="mb-1 font-semibold">{h.title}</div>
        {h.text}
        {/* every popup leads on to the step-by-step cards (the card for this situation, when there is one) */}
        <a href={`/how${CARD_FOR_TOPIC[topic] ? `#${CARD_FOR_TOPIC[topic]}` : ''}`} className="mt-2 block font-semibold text-[#0B6B5E] hover:underline">How do I…? →</a>
      </div>
    </details>
  );
}
