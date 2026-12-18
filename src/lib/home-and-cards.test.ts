// The last tasks before the freeze (25 Nov 2026): the manager's papers page and the home page in LT / EN, the rule
// cards in Lithuanian, and the home page's facts telling the truth (rules that are not checked are not counted).
import { describe, expect, it } from 'vitest';
import { PAPERS_MANAGER_TEXTS } from './papers-manager-texts';
import { CONTACT_EMAIL, HOME_TEXTS, homeTexts } from './home-texts';
import { RULES, checkWorker, type RuleId, type WorkShift } from './rules/rules';
import { explain } from './rules/messages';

const sh = (day: string, start = '10:00', end = '22:00', rate = 1, kind = 'planned'): WorkShift =>
  ({ id: `${day}-${start}`, worker_id: 'w', day, start_time: start, end_time: end, kind, rate });

describe('LT / EN', () => {
  it('the manager’s papers page and the home page have every text in both languages', () => {
    expect(Object.keys(PAPERS_MANAGER_TEXTS.lt).sort()).toEqual(Object.keys(PAPERS_MANAGER_TEXTS.en).sort());
    expect(Object.keys(HOME_TEXTS.lt).sort()).toEqual(Object.keys(HOME_TEXTS.en).sort());
    expect(HOME_TEXTS.lt.steps).toHaveLength(4);
    expect(HOME_TEXTS.en.steps[3]).toEqual(['Close the month', 'Hours, double pay and sick days go to your accountant in one file.']);
  });

  it('the home page is Lithuanian unless English is asked for', () => {
    expect(homeTexts(undefined).tryDemo).toBe('Išbandyti demonstraciją');
    expect(homeTexts('en').tryDemo).toBe('Try the demo');
    expect(homeTexts('en').tagline).toBe('Broken rules shown before the week is sent. No phone calls when someone is sick. No paper at month end.');
    // 1.0.1: no promise of a lawful schedule — the rules are checked, and that is not legal advice
    for (const lang of ['en', 'lt'] as const) {
      const all = JSON.stringify({ ...HOME_TEXTS[lang], facts: HOME_TEXTS[lang].facts(11) });
      expect(all).not.toMatch(/No fines|follow the Labour Code|legally|baudų|atitinkantys|pagal įstatymą/);
    }
    expect(HOME_TEXTS.en.title).toBe('Restaurant schedules checked against the Labour Code.');
    expect(HOME_TEXTS.lt.title).toBe('Restoranų darbo grafikai, tikrinami pagal Darbo kodeksą.');
    expect(HOME_TEXTS.en.footerThesis).toContain('not legal advice');
    expect(HOME_TEXTS.lt.footerThesis).toContain('tai nėra teisinė konsultacija');
  });

  it('a warning card reads in Lithuanian, numbers and days included', () => {
    const long = checkWorker([sh('2026-10-28', '07:00', '22:00')]).find((v) => v.rule === 'R1')!;
    const e = explain(long, 44, 'lt');
    expect(e.title).toBe('Pamaina per ilga');
    expect(e.here).toBe('Tr 28 pamaina trunka 15 darbo val. Riba – 12.');
    const rest = checkWorker([sh('2026-11-09', '10:00', '22:00'), sh('2026-11-10', '06:00', '12:00')]).find((v) => v.rule === 'R6')!;
    expect(explain(rest, undefined, 'lt').here).toBe('Tarp pamainų Pr 9 ir An 10 tik 8 val. poilsio. Reikia bent 11.');
    expect(explain(long, 44, 'en').here).toBe('The shift on Wed 28 is 15 hours of work. The limit is 12.');   // English unchanged
  });
});

describe('the home page says only what is true', () => {
  it('counts only the rules that are really checked (R9 overtime is not)', () => {
    const checked = (Object.keys(RULES) as RuleId[]).filter((id) => RULES[id].checked !== false).length;
    expect(checked).toBe(11);
    expect(HOME_TEXTS.en.facts(checked)[0]).toBe('11 Labour Code rules checked');
    expect(HOME_TEXTS.lt.facts(checked)[0]).toBe('11 Darbo kodekso taisyklių tikrinama');
  });

  it('shows no contact address until one is given', () => {
    expect(CONTACT_EMAIL).toBe('');
  });
});
