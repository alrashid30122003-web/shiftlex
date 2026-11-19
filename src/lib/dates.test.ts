// Public holidays: every one has a name, and the list is the one of the Labour Code (Art. 123(1)).
import { describe, expect, it } from 'vitest';
import { HOLIDAYS, HOLIDAY_NAMES, holidayName, isoDow } from './dates';

describe('public holidays', () => {
  it('each year has the 16 holidays of the Labour Code, every one with a name', () => {
    for (const year of ['2026', '2027']) {
      const days = [...HOLIDAYS].filter((d) => d.startsWith(year));
      expect(days).toHaveLength(16);
      expect(days.every((d) => (holidayName(d) ?? '').length > 3)).toBe(true);
    }
    expect(Object.keys(HOLIDAY_NAMES)).toHaveLength(32);
  });
  it('says which holiday a day is, and nothing on an ordinary day', () => {
    expect(holidayName('2026-11-01')).toBe('All Saints’ Day');
    expect(holidayName('2026-11-02')).toBe('All Souls’ Day (Vėlinės)');
    expect(holidayName('2026-12-25')).toBe('Christmas Day');
    expect(holidayName('2027-03-28')).toBe('Easter Sunday');
    expect(holidayName('2026-10-28')).toBeNull();
  });
  it('the holidays that move are on the right weekday: Easter on Sunday and Monday, Mother’s and Father’s Day on a Sunday', () => {
    const on = (name: string) => Object.entries(HOLIDAY_NAMES).filter(([, n]) => n === name).map(([d]) => isoDow(d));
    expect(on('Easter Sunday')).toEqual([7, 7]);
    expect(on('Easter Monday')).toEqual([1, 1]);
    expect(on('Mother’s Day')).toEqual([7, 7]);
    expect(on('Father’s Day')).toEqual([7, 7]);
  });
});
