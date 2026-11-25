// "Labour Code Art. 115(3)" as a link to the official consolidated text of the Labour Code (opens in a new tab).
// In Lithuanian it reads "DK 115 str. 3 d.". RuleRef adds the rule number: "Rule R2 · Labour Code Art. 115(3)".
import { LAW_URL, RULES, type RuleId } from '@/lib/rules/rules';
import { ltArticle } from '@/lib/rules/messages';

export function LawLink({ article, lang = 'en', bare = false }: { article: string; lang?: string; bare?: boolean }) {
  const text = lang === 'lt' ? ltArticle(article) : bare ? article : `Labour Code ${article}`;
  return (
    <a href={LAW_URL} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-[#0B6B5E]"
      title={lang === 'lt' ? 'Atidaro oficialų Darbo kodekso tekstą (naujame skirtuke)' : 'Opens the official text of the Labour Code (new tab)'}>
      {text}
    </a>
  );
}

export function RuleRef({ rule, lang = 'en' }: { rule: RuleId; lang?: string }) {
  return <>{lang === 'lt' ? 'Taisyklė' : 'Rule'} {rule} · <LawLink article={RULES[rule].article} lang={lang} /></>;
}
