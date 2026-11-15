// Busy days, the parts without a database: how many people a station needs on a day, ranges of days, and how busy
// days are shown. (Saving, copying and the Monday reminder are tested against the database in story.test.ts.)
import { describe, expect, it } from 'vitest';
import { daysInRange, groupBusy, need, needsSummary, rangeLabel, type BusyDay } from './busy';

const grill = { id: 'GR', name: 'Grill', headcount: 1 }, bar = { id: 'BA', name: 'Bar', headcount: 2 }, salad = { id: 'SA', name: 'Salad' };
const party = { GR: 2, BA: 3, SA: 1 };
const busy: BusyDay[] = ['2026-11-20', '2026-11-21', '2026-11-22'].map((day) => ({ day, note: 'Company party', needs: party }));

describe('Busy days', () => {
  it('a busy day needs the number the manager gave; every other day needs the station’s normal number', () => {
    expect([need(grill, '2026-11-20', busy), need(bar, '2026-11-21', busy), need(salad, '2026-11-22', busy)]).toEqual([2, 3, 1]);
    expect([need(grill, '2026-11-19', busy), need(bar, '2026-11-19', busy), need(salad, '2026-11-19', busy)]).toEqual([1, 2, 1]);   // Thursday: normal
  });

  it('there is no usual number for a weekday: a quiet weekend needs the normal 1 per station', () => {
    const nextWeekend = ['2026-11-27', '2026-11-28', '2026-11-29'];                // Fri–Sun one week later, not marked
    expect(nextWeekend.map((d) => need(grill, d, busy))).toEqual([1, 1, 1]);
    expect(nextWeekend.map((d) => need(salad, d, []))).toEqual([1, 1, 1]);
  });

  it('several days in a row are one range; a range that is backwards, too long or not a date is refused', () => {
    expect(daysInRange('2026-11-20', '2026-11-22')).toEqual(['2026-11-20', '2026-11-21', '2026-11-22']);
    expect(daysInRange('2026-11-20', '2026-11-20')).toEqual(['2026-11-20']);
    expect(daysInRange('2026-11-30', '2026-12-01')).toEqual(['2026-11-30', '2026-12-01']);   // across a month
    expect([daysInRange('2026-11-22', '2026-11-20'), daysInRange('2026-11-01', '2026-11-20'), daysInRange('', ''), daysInRange('2026-13-40', '2026-13-41')]).toEqual([null, null, null, null]);
    expect([rangeLabel('2026-11-20', '2026-11-22'), rangeLabel('2026-11-20', '2026-11-20')]).toEqual(['Fri 20 – Sun 22', 'Fri 20']);
  });

  it('the schedule shows days in a row with the same numbers as one line, and only the stations that need more', () => {
    const other: BusyDay = { day: '2026-11-25', note: 'Match night', needs: { GR: 1, BA: 4, SA: 1 } };
    expect(groupBusy([...busy, other]).map((b) => [b.from, b.to, b.note])).toEqual([['2026-11-20', '2026-11-22', 'Company party'], ['2026-11-25', '2026-11-25', 'Match night']]);
    expect(needsSummary(party, [grill, bar, salad])).toBe('Grill 2, Bar 3');
    expect(needsSummary({ GR: 1, BA: 2, SA: 1 }, [grill, bar, salad])).toBe('');
  });
});
