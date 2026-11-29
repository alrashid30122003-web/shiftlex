export const dynamic = 'force-dynamic';

import { getSession } from '@/lib/session';
import { SiteHeader } from '@/components/SiteHeader';
import { Help } from '@/components/Help';
import { RuleRef } from '@/components/LawLink';
import { LAW_CHECKED_ON, LAW_URL, RULES, type RuleId } from '@/lib/rules/rules';
import { textOf } from '@/lib/rules/messages';

// Public page: every Labour Code rule, in plain words, in Lithuanian or English (?lang=lt|en; else the language of the
// login). The texts come from src/lib/rules/messages.ts and the ids and articles from the rules engine itself
// (src/lib/rules/rules.ts), so this page cannot drift from the code. A rule the engine does not check yet is greyed out.
const LIMITS: Record<'en' | 'lt', Record<RuleId, string>> = {
  en: { R1: '≤ 12 h', R2: '≤ 52 h', R3: '≤ 60 h', R4: '≤ 48 h avg.', R5: '≤ 6 days', R6: '≥ 11 h', R7: '≥ 35 h', R8: 'not in a row',
    R9: '≤ 8 h / 7 days', R10: 'double pay', R11: '1.5× pay', R12: '7 days ahead' },
  lt: { R1: '≤ 12 val.', R2: '≤ 52 val.', R3: '≤ 60 val.', R4: '≤ 48 val. vid.', R5: '≤ 6 d.', R6: '≥ 11 val.', R7: '≥ 35 val.', R8: 'ne iš eilės',
    R9: '≤ 8 val. / 7 d.', R10: 'dvigubai', R11: '1,5×', R12: 'prieš 7 d.' },
};
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  lt: ['sausio', 'vasario', 'kovo', 'balandžio', 'gegužės', 'birželio', 'liepos', 'rugpjūčio', 'rugsėjo', 'spalio', 'lapkričio', 'gruodžio'],
};
const T = {
  en: {
    title: 'The rules',
    based: (date: string) => `Based on the Labour Code of Lithuania. Checked against the official consolidated text on ${date}. ShiftLex checks the schedule; the employer stays responsible.`,
    hours: 'A 10:00–22:00 shift with a 2-hour unpaid break counts as 10 hours of work.',
    when: 'Checked every time the schedule changes. Weekly limits look at any 7 days in a row, not only Monday to Sunday.',
    ifBroken: 'If it is broken:', notChecked: 'not checked yet', lawText: 'Official text of the Labour Code', newTab: 'opens in a new tab', language: 'Language',
    date: (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS.en[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`,
  },
  lt: {
    title: 'Taisyklės',
    based: (date: string) => `Pagal Lietuvos Respublikos darbo kodeksą. Sutikrinta su oficialia suvestine redakcija (${date}). ShiftLex tikrina grafiką; atsakomybė lieka darbdaviui.`,
    hours: '10:00–22:00 pamaina su 2 valandų nemokama pertrauka skaičiuojama kaip 10 darbo valandų.',
    when: 'Tikrinama kiekvieną kartą, kai grafikas keičiasi. Savaitės ribos taikomos bet kurioms 7 dienoms iš eilės, ne tik nuo pirmadienio iki sekmadienio.',
    ifBroken: 'Jei pažeista:', notChecked: 'dar netikrinama', lawText: 'Oficialus Darbo kodekso tekstas', newTab: 'atsidaro naujame skirtuke', language: 'Kalba',
    date: (iso: string) => `${iso.slice(0, 4)} m. ${MONTHS.lt[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))} d.`,
  },
};

export default async function RulesPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const s = await getSession();
  const { lang: asked } = await searchParams;
  const lang = asked === 'lt' || asked === 'en' ? asked : s?.lang === 'lt' ? 'lt' : 'en';
  const t = T[lang];
  return (
    <>
      <SiteHeader session={s} current="/rules" lang={lang} />
      <main className="mx-auto w-full max-w-[880px] flex-1 px-4 py-12 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="flex items-center text-[32px] font-bold tracking-tight">{t.title}<Help topic="rules" /></h1>
          <nav aria-label={t.language} className="ml-auto flex gap-1">
            {(['lt', 'en'] as const).map((l) => (
              <a key={l} href={`/rules?lang=${l}`} aria-current={l === lang ? 'true' : undefined}
                className={`min-w-[44px] rounded-lg px-2 py-1.5 text-center text-xs font-bold ${l === lang ? 'bg-[#15201B] text-white' : 'border border-[#C9D3CE] bg-white text-[#4B5A53]'}`}>{l.toUpperCase()}</a>
            ))}
          </nav>
        </div>
        <p className="mt-2">{t.based(t.date(LAW_CHECKED_ON))}</p>
        <p className="mt-1 text-[#4B5A53]">{t.hours}</p>
        <p className="mt-1 text-[#4B5A53]">{t.when}</p>
        <p className="mt-2 text-sm">
          <a href={LAW_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0B6B5E] underline underline-offset-2">{t.lawText} ↗</a>
          <span className="ml-1 text-xs text-[#6B7872]">({t.newTab})</span>
        </p>
        <table className="mt-8 w-full text-sm">
          <tbody className="divide-y divide-[#DCE3DF] border-y border-[#DCE3DF]">
            {(Object.keys(RULES) as RuleId[]).map((id) => {
              const x = textOf(id, lang), off = RULES[id].checked === false;
              return (
                <tr key={id}>
                  <td className="py-3 pr-4 align-top">
                    <div className={`font-semibold ${off ? 'text-[#6B7872]' : ''}`}>
                      {x.law}{off && <span className="ml-2 whitespace-nowrap rounded-full bg-[#EEF1EF] px-2 py-px text-[11px] font-semibold text-[#4B5A53]">{t.notChecked}</span>}
                    </div>
                    <div className={`mt-0.5 ${off ? 'text-[#6B7872]' : 'text-[#4B5A53]'}`}>{t.ifBroken} {x.action}</div>
                    <div className="mt-1 text-[11px] text-[#6B7872]"><RuleRef rule={id} lang={lang} /></div>
                  </td>
                  <td className={`whitespace-nowrap py-3 text-right align-top font-mono ${off ? 'text-[#9AA8A1]' : 'text-[#0B6B5E]'}`}>{LIMITS[lang][id]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </main>
    </>
  );
}
