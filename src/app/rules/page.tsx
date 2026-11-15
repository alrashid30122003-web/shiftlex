export const dynamic = 'force-dynamic';

import { getSession } from '@/lib/session';
import { SiteHeader } from '@/components/SiteHeader';
import { Help } from '@/components/Help';
import { RULES, type RuleId } from '@/lib/rules/rules';
import { textOf } from '@/lib/rules/messages';

// Public page: every Labour Code rule the system checks, in plain words. The texts come from src/lib/rules/messages.ts
// and the ids and articles from the rules engine itself (src/lib/rules/rules.ts), so this page cannot drift from the code.
const limits: Record<RuleId, string> = {
  R1: '≤ 12 h', R2: '≤ 52 h', R3: '≤ 60 h', R4: '≤ 48 h avg.', R5: '≤ 6 days', R6: '≥ 11 h',
  R7: '≥ 35 h', R8: '—', R10: 'double pay', R11: '1.5× pay', R12: '7 days ahead',
};

export default async function RulesPage() {
  const s = await getSession();
  return (
    <>
      <SiteHeader session={s} current="/rules" />
      <main className="mx-auto w-full max-w-[880px] flex-1 px-4 py-12 sm:px-8">
        <div className="flex items-center"><h1 className="text-[32px] font-bold tracking-tight">The rules</h1><Help topic="rules" /></div>
        <p className="mt-2 text-[#4B5A53]">Checked every time the schedule changes. Weekly limits look at any 7 days in a row, not only Monday to Sunday.</p>
        <table className="mt-8 w-full text-sm">
          <tbody className="divide-y divide-[#DCE3DF] border-y border-[#DCE3DF]">
            {(Object.keys(RULES) as RuleId[]).map((id) => (
              <tr key={id}>
                <td className="py-3 pr-4 align-top">
                  <div className="font-semibold">{textOf(id).law}</div>
                  <div className="mt-0.5 text-[#4B5A53]">If it is broken: {textOf(id).action}</div>
                  <div className="mt-1 text-[11px] text-[#6B7872]">Rule {id} · Labour Code {RULES[id].article}</div>
                </td>
                <td className="whitespace-nowrap py-3 text-right align-top font-mono text-[#0B6B5E]">{limits[id]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </main>
    </>
  );
}
