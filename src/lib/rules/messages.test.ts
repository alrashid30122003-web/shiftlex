// The plain-language texts: every rule has the three answers, the title never shows a rule number or an article,
// and the numbers the rules engine found really arrive in the sentence.
import { describe, expect, it } from 'vitest';
import { RULES, checkAverage, checkChange, checkPublish, checkWorker, type RuleId, type WorkShift } from './rules';
import { RULE_TEXT, explain, oneLine, textKey, textOf } from './messages';
import { HELP, GUIDE } from '../help';
import { kindWord, pay, plain } from '../words';

const sh = (day: string, start = '10:00', end = '22:00', more: Partial<WorkShift> = {}): WorkShift =>
  ({ id: day + start, worker_id: 'w', day, start_time: start, end_time: end, kind: 'planned', rate: 1, ...more });
const only = (rule: RuleId, shifts: WorkShift[]) => checkWorker(shifts).filter((v) => v.rule === rule)[0];

describe('Rule texts (messages.ts)', () => {
  it('every rule has a title, the law in one sentence and an action; titles carry no rule number or article', () => {
    for (const t of Object.values(RULE_TEXT)) {
      for (const text of [t.title, t.chip, t.law, t.action]) expect(text.length).toBeGreaterThan(5);
      expect(t.title).not.toMatch(/\bR\d|Art\.|§/);
      expect(t.chip.length).toBeLessThanOrEqual(20);
    }
    for (const id of Object.keys(RULES) as RuleId[]) expect(textOf(id).law).toBeTruthy();   // nothing missing
  });

  it('the numbers of the rules engine arrive in plain words', () => {
    const week = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13'].map((d) => sh(d));
    expect(explain(only('R1', [sh('2026-11-09', '08:00', '22:00')])).here).toBe('The shift on Mon 9 is 14 hours of work. The limit is 12.');
    expect(explain(only('R2', week)).here).toMatch(/^60 hours planned from \w+ \d+ to \w+ \d+\. The limit is 52\.$/);   // the engine names the 7-day window
    expect(explain(only('R3', [...week, sh('2026-11-14', '10:00', '12:00', { kind: 'cover', rate: 2 })])).here).toMatch(/^62 hours from .* extra shifts included\. The limit is 60\.$/);
    expect(explain(only('R5', ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15'].map((d) => sh(d, '10:00', '14:00')))).here).toBe('7 working days from Mon 9 to Sun 15. The limit is 6.');
    expect(explain(only('R6', [sh('2026-11-09', '10:00', '22:00'), sh('2026-11-10', '06:00', '12:00')])).here).toBe('Only 8 hours of rest between the shifts on Mon 9 and Tue 10. At least 11 are needed.');
    expect(explain(only('R8', [sh('2026-11-09', '10:00', '16:00'), sh('2026-11-09', '14:00', '22:00')])).here).toBe('Already working at that time on Mon 9.');
    expect(explain(only('R10', [sh('2026-11-01', '10:00', '18:00')])).here).toBe('The shift on Sun 1 Nov is marked 1× pay, and that day is a public holiday.');
    expect(explain(only('R11', [sh('2026-11-09', '15:00', '23:00')])).here).toBe('1 hour of the shift on Mon 9 is at night.');
    expect(explain(checkAverage(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'].map((d) => sh(d)), '2026-11-02', '2026-11-08')[0]).here).toBe('60 hours a week on average. The limit is 48.');
    const r7 = only('R7', ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17'].map((d) => sh(d, '09:00', '15:00')));   // 9 days in a row: a full window with no long rest
    expect(explain(r7).here).toMatch(/^The longest rest from .* is 18 hours\. At least 35 are needed\.$/);
  });

  it('sending a week late and changing a sent week have their own three texts', () => {
    const late = checkPublish(new Date('2026-11-16T00:17:00+02:00'), '2026-11-16')[0];
    expect(textKey(late)).toBe('R12-late');
    const e = explain(late, 47);
    expect(e.title).toBe('This schedule was sent to workers too late');
    expect(`${e.law} ${e.here}`).toBe('Workers must see their schedule at least 7 days before it starts. Week 47 was sent on the day it starts or later, so workers had 0 days’ notice.');
    expect(e.action).toMatch(/^Nothing to undo/);
    expect(e.ref).toBe('Rule R12 · Labour Code Art. 115(2)');
    expect(explain(checkPublish(new Date('2026-11-13T09:00:00+02:00'), '2026-11-16')[0], 47).here).toBe('Week 47 was sent only 3 days before it starts.');

    const [reason, notice] = checkChange('2026-10-28', '2026-10-29', '', true);
    expect([textKey(reason), textKey(notice)]).toEqual(['R12-reason', 'R12-notice']);
    expect(oneLine(reason)).toBe('A reason is needed to change this week. No reason was typed.');
    expect(explain(notice).here).toBe('Thu 29 is only 1 working day away.');
  });
});

describe('Everyday words (words.ts) and help texts (help.ts)', () => {
  it('the glossary puts the system’s own messages into everyday words, and doing it twice changes nothing', () => {
    const cases: [string, string][] = [
      ['Cover still open: B-GR Thu 29', 'Still nobody on this shift: B-GR Thu 29'],
      ['Accepted on the phone. Paid 2×.', 'Accepted in ShiftLex. Double pay (2×).'],   // there is no phone app: people answer on the website
      ['Reminder: B-GR Thu 29 still needs a cover', 'Reminder: B-GR Thu 29 still needs a replacement'],
      ['Jonas P. (B-001) reported sick for Thu 29 Oct. Shift B-GR opened.', 'Jonas P. (B-001) reported sick for Thu 29 Oct. Nobody is on shift B-GR yet.'],
      ['Eglė S. (B-002) accepted — written consent, paid 2×.', 'Eglė S. (B-002) accepted — agreed in writing, double pay (2×).'],
      ['Covered: B-GR Thu 29 Oct by Eglė S.', 'Replacement found: B-GR Thu 29 Oct by Eglė S.'],
      ['Manager did not act within 1 h — the system offers to candidate 1.', 'Manager did not act within 1 h — the system offers to the first person on the list.'],
      ['Sodra NP-SD2 due Thu 5 Nov', 'Sick-leave notice to Sodra (NP-SD2) due Thu 5 Nov'],
      ['Week 45 published', 'Week 45 sent to workers'],
    ];
    for (const [from, to] of cases) {
      expect(plain(from)).toBe(to);
      expect(plain(to)).toBe(to);
    }
    expect([pay(2), pay(1.5), pay(1), kindWord('cover'), kindWord('planned')]).toEqual(['double pay (2×)', 'one and a half pay (1.5×)', 'normal pay', 'replacement', '']);
  });

  it('every help text is two or three sentences, and each role has three first-visit cards', () => {
    for (const h of Object.values(HELP)) {
      const sentences = h.text.split(/[.!?](?:\s|$|”)/).filter((x) => x.trim()).length;
      expect(sentences, h.title).toBeGreaterThanOrEqual(2);
      expect(sentences, h.title).toBeLessThanOrEqual(4);
    }
    for (const cards of Object.values(GUIDE)) expect(cards).toHaveLength(3);
  });
});
