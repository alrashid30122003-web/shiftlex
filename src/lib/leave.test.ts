// Leave early / come late, the parts without a database: which hours nobody covers, what the remaining hours pay,
// the split itself and the plain sentences. (The whole story — ask, yes, offer, accept, month end — runs against the
// database in story.test.ts.)
import { describe, expect, it } from 'vitest';
import { MISSING_CHOICES, choiceText, owesText, shortSpan, splitOf, takeoverRate, uncovered, uncoveredLabel, workerSummary } from './leave';
import { checkWorker, type WorkShift } from './rules/rules';
import { whyTaker } from './rules/messages';
import { BREAK_RULES } from './rotation';

const row = (start_time: string, end_time: string, worker_id: string | null = 'w') => ({ start_time, end_time, worker_id });
const day = { start: '10:00', end: '22:00' };

describe('Which hours of a station’s day nobody covers', () => {
  it('(a) 10–17 and 17–22 on the same station and day: nothing is uncovered', () => {
    expect(uncovered([row('10:00', '17:00', 'Eglė'), row('17:00', '22:00', 'Lukas')], day)).toEqual([]);
  });

  it('(b) 10–17 alone: “17–22 nobody yet”', () => {
    const gaps = uncovered([row('10:00', '17:00', 'Eglė')], day);
    expect(gaps).toEqual([{ start: '17:00', end: '22:00', have: 0 }]);
    expect(uncoveredLabel(gaps[0])).toBe('17–22 nobody yet');
    // coming late instead: the first hours are the uncovered ones; a row without a worker is not somebody
    expect(uncovered([row('15:00', '22:00', 'Eglė'), row('10:00', '15:00', null)], day).map((g) => uncoveredLabel(g))).toEqual(['10–15 nobody yet']);
  });

  it('a busy day that needs two people: the hours with only one are named, the rest is fine', () => {
    const two = [row('10:00', '22:00', 'Jonas'), row('10:00', '17:00', 'Eglė')];
    expect(uncovered(two, day, 2).map((g) => uncoveredLabel(g, 2))).toEqual(['17–22 1 of 2']);
    expect(uncovered([...two, row('17:00', '22:00', 'Lukas')], day, 2)).toEqual([]);
    expect(shortSpan({ start: '09:00', end: '21:30' })).toBe('9–21:30');
  });
});

describe('What the remaining hours pay', () => {
  const lukas = (kind: string, rate: number): WorkShift => ({ id: 'take', worker_id: 'Lukas', day: '2026-10-30', start_time: '17:00', end_time: '22:00', kind, rate });

  it('(c) on a rest day after the week was sent to workers: double; planned 7 days ahead: normal', () => {
    expect(takeoverRate('2026-10-28', '2026-10-30', true)).toBe(2);   // Lukas, Friday in a week that was already sent: his rest day at short notice
    expect(takeoverRate('2026-10-28', '2026-11-04', true)).toBe(1);   // a reserve worker, told exactly 7 days ahead
    expect(takeoverRate('2026-10-28', '2026-11-03', true)).toBe(2);   // 6 days ahead is still short notice
    expect(takeoverRate('2026-10-28', '2026-10-30', false)).toBe(1);  // the week is not sent yet: it is still being planned
  });

  it('the rules engine agrees: extra hours on a rest day must be double, hours planned in time are ordinary hours', () => {
    expect(checkWorker([lukas('cover', 2)])).toEqual([]);
    expect(checkWorker([lukas('cover', 1)]).map((v) => v.rule)).toEqual(['R10']);   // why a 1× takeover is saved as a planned shift, never as a cover
    expect(checkWorker([lukas('planned', 1)])).toEqual([]);
  });
});

describe('The split and its sentences', () => {
  const friday = { mode: 'leave' as const, at_time: '17:00', old_start: '10:00', old_end: '22:00', day: '2026-10-30' };

  it('leave at 17:00 from a 10–22 shift: 7 hours instead of 12, the last 5 need someone else', () => {
    expect(splitOf(friday, null)).toEqual({ keep: { start: '10:00', end: '17:00' }, rest: { start: '17:00', end: '22:00' }, before: 12, after: 7, missing: 5, restHours: 5 });
    expect(workerSummary(friday, null)).toBe('You’ll work 10:00–17:00 on Friday, 7 hours instead of 12. The last 5 hours need someone else — your manager will arrange it. You don’t need to find anyone.');
  });

  it('come late at 15:00: the first 5 hours need someone else', () => {
    const late = { ...friday, mode: 'late' as const, at_time: '15:00' };
    expect(splitOf(late, null)).toMatchObject({ keep: { start: '15:00', end: '22:00' }, rest: { start: '10:00', end: '15:00' }, missing: 5 });
    expect(workerSummary(late, null)).toBe('You’ll work 15:00–22:00 on Friday, 7 hours instead of 12. The first 5 hours need someone else — your manager will arrange it. You don’t need to find anyone.');
  });

  it('with unpaid breaks the worked hours are counted after the break', () => {
    // 10–22 with a 2 h break = 10 h; 10–17 with a 1 h break = 6 h: 4 worked hours are missing, though 5 hours of the day need someone
    expect(splitOf(friday, BREAK_RULES.standard.rule)).toMatchObject({ before: 10, after: 6, missing: 4, restHours: 5 });
  });

  it('the three choices and the plain sentences', () => {
    expect(MISSING_CHOICES.map((c) => c.label)).toEqual(['Don’t pay me for them (most people choose this)', 'Take them from my holiday days', 'I’ll work them another day this month']);
    expect([choiceText('unpaid', 5), choiceText('holiday', 5), choiceText('makeup', 1)]).toEqual(
      ['don’t pay the missing 5 hours', 'take the missing 5 hours from holiday days', 'work the missing 1 hour another day this month']);
    expect(owesText('Eglė', 5)).toBe('Eglė still owes 5 hours this month — pick a day.');
    expect(whyTaker({ tier: 2, reserve: false }, 'grill', '17:00', '22:00')).toBe('Trained for the grill, free that evening, and within the law’s hours.');
    expect(whyTaker({ tier: 1, reserve: false }, 'grill', '10:00', '13:00')).toBe('Works at the grill too, free that morning, and within the law’s hours.');
  });
});
