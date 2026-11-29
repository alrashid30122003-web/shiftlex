// The Rules page texts (25 Nov 2026): the asked wording of R4, R8, R9, R10 and R12, R9 shown but not checked by the
// engine, every text also in Lithuanian, the articles in Lithuanian form, and one link and one date for the law text.
import { describe, expect, it } from 'vitest';
import { LAW_CHECKED_ON, LAW_URL, RULES, checkWorker, type RuleId, type WorkShift } from './rules';
import { RULE_TEXT, RULE_TEXT_LT, explain, ltArticle, textOf } from './messages';

const sh = (day: string, start = '10:00', end = '22:00', rate = 1, kind = 'planned'): WorkShift =>
  ({ id: `${day}-${start}`, worker_id: 'w', day, start_time: start, end_time: end, kind, rate });

describe('the Rules page', () => {
  it('says the rules as asked', () => {
    expect(textOf('R4').law).toMatch(/^Over the accounting period \(here: one month\)/);
    // R8 as Art. 115(4) says it: no two shifts in a row (29 Nov 2026; until then "at the same time")
    expect(textOf('R8').law).toMatch(/^A worker may not be put on two shifts in a row/);
    expect(textOf('R8', 'lt').law).toMatch(/^Draudžiama skirti darbuotoją dirbti dvi pamainas iš eilės/);
    expect(RULES.R8.title).toBe('No two shifts in a row');
    expect(textOf('R9').law).toBe('Overtime: at most 8 hours in any 7 days, 12 with the worker’s written agreement, and 180 hours a year.');
    expect(RULES.R9.article).toBe('Art. 119');
    expect(textOf('R10').law).toBe('Work on a public holiday, or a shift added on a day off after the schedule was sent, is paid at least double. The worker must agree to it.');
    expect(textOf('R10').action).toBe('Nothing — the site marks it as double pay by itself, and the worker’s Accept is saved as their agreement.');
    expect(textOf('R12').law).toContain('A sent schedule may be changed only for a reason, with 2 working days’ notice.');
    expect(textOf('R12').action).toBe('Write the reason when you change a sent week. Very late changes are recorded in the log.');
  });

  it('shows R9 as not checked yet: the engine never reports it', () => {
    expect(RULES.R9.checked).toBe(false);
    expect((Object.keys(RULES) as RuleId[]).filter((id) => RULES[id].checked === false)).toEqual(['R9']);
    const heavy = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15'].map((d) => sh(d, '08:00', '22:00'));
    expect(checkWorker(heavy).map((v) => v.rule)).not.toContain('R9');
  });

  it('a red R10 card says how to fix it (the general text says the site does it by itself)', () => {
    const v = checkWorker([sh('2026-11-01', '10:00', '18:00')]).find((x) => x.rule === 'R10')!;
    expect(explain(v).fix).toMatch(/Remove it and add it again/);
  });

  it('has every rule in Lithuanian too, with the article written the Lithuanian way', () => {
    for (const id of Object.keys(RULES) as RuleId[]) {
      expect(textOf(id, 'lt').law, id).toBeTruthy();
      expect(textOf(id, 'lt').action, id).toBeTruthy();
      expect(textOf(id, 'lt').law, id).not.toBe(textOf(id, 'en').law);
    }
    expect(Object.keys(RULE_TEXT_LT).sort()).toEqual(Object.keys(RULE_TEXT).filter((k) => !k.startsWith('R12')).sort());
    expect(ltArticle('Art. 115(3)')).toBe('DK 115 str. 3 d.');
    expect(ltArticle('Art. 114(1), 119(3)')).toBe('DK 114 str. 1 d., 119 str. 3 d.');
    expect(ltArticle('Art. 119')).toBe('DK 119 str.');
  });

  it('links to one official text and keeps the date of the check in one place', () => {
    expect(LAW_URL).toBe('https://e-seimas.lrs.lt/portal/legalAct/lt/TAD/10c6bfd07bd511e6a0f68fd135e6f40c');
    expect(LAW_CHECKED_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
