// A rule warning as a small card that answers three questions in plain words:
//   what happened (bold title) · why it matters (the law in one everyday sentence, then this case) · what to do.
// The rule id and the article are one small grey line at the bottom. All texts come from src/lib/rules/messages.ts.
import { explain, type Explained } from '@/lib/rules/messages';
import type { Violation } from '@/lib/rules/rules';
import { RuleRef } from './LawLink';

// Problems of the same kind share one card (nine people over the weekly limit = one card with nine lines).
export function RuleCards({ violations, name, week, anchors = false, className = 'grid gap-3 lg:grid-cols-2', lang = 'en' }: {
  violations: Violation[]; name?: (workerId: string) => string | undefined; week?: number; anchors?: boolean; className?: string; lang?: string;
}) {
  const groups = new Map<string, Explained[]>();
  for (const v of [...violations].sort((a, b) => Number(b.level === 'error') - Number(a.level === 'error'))) {
    const e = explain(v, week, lang);
    groups.set(e.key, [...(groups.get(e.key) ?? []), e]);
  }
  return (
    <div className={className}>
      {[...groups.values()].map((items) => {
        const e = items[0], red = items.some((x) => x.level === 'error');
        const who = (x: Explained) => (x.worker_id ? name?.(x.worker_id) : undefined);
        return (
          <article key={e.key} id={anchors ? `rule-${e.key}` : undefined} className={`scroll-mt-4 rounded-lg border px-4 py-3 text-sm ${red ? 'border-[#E8B4A8] bg-[#FDF3F0]' : 'border-[#EBD3AE] bg-[#FFF8EC]'}`}>
            <h3 className={`font-bold ${red ? 'text-[#8F2414]' : 'text-[#7A4B00]'}`}>{e.title}</h3>
            {items.some(who) ? (
              <>
                <p className="mt-1">{e.law}</p>
                <ul className="mt-1 space-y-0.5">{items.map((x, i) => <li key={i}><b>{who(x) ?? (lang === 'lt' ? 'Vienas žmogus' : 'One person')}:</b> {x.here}</li>)}</ul>
              </>
            ) : (
              <p className="mt-1">{e.law} {items.map((x) => x.here).filter((t, i, all) => all.indexOf(t) === i).join(' ')}</p>
            )}
            <p className="mt-2"><span className="font-semibold">{lang === 'lt' ? 'Ką daryti: ' : 'What to do: '}</span>{e.fix ?? e.action}</p>
            <p className="mt-2 text-[11px] text-[#6B7872]"><RuleRef rule={e.rule} lang={lang} /></p>
          </article>
        );
      })}
    </div>
  );
}

// One problem on one line, for lists of people (who can take a shift) and for the pattern cards.
export function RuleLine({ v, week, lang = 'en' }: { v: Violation; week?: number; lang?: string }) {
  const e = explain(v, week, lang);
  return (
    <span className={`text-xs ${e.level === 'error' ? 'text-[#8F2414]' : 'text-[#7A4B00]'}`}>
      <b>{e.title}.</b> {e.here} <span className="whitespace-nowrap text-[11px] font-normal text-[#6B7872]"><RuleRef rule={e.rule} lang={lang} /></span>
    </span>
  );
}
