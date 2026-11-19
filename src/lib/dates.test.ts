// Public holidays: every one has a name, and the list is the one of the Labour Code (Art. 123(1)).
import { describe, expect, it } from 'vitest';
import { HOLIDAYS, HOLIDAY_NAMES, holidayName, isoDow, weekChoices } from './dates';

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

describe('the "go to week" list', () => {
  it('lists whole weeks from the week of the first day to the week of the last day, each under its month', () => {
    const weeks = weekChoices('2026-10-01', '2026-12-31');
    expect(weeks).toHaveLength(14);
    expect(weeks[0]).toEqual({ monday: '2026-09-28', week: 40, range: '28 Sep – 4 Oct', month: 'October 2026' });
    expect(weeks[13]).toEqual({ monday: '2026-12-28', week: 53, range: '28 Dec – 3 Jan', month: 'December 2026' });
    expect(weeks.filter((w) => w.month === 'November 2026').map((w) => w.week)).toEqual([45, 46, 47, 48]);
  });
  it('one day gives its own week, and a list never grows without end', () => {
    expect(weekChoices('2026-11-20', '2026-11-20').map((w) => w.monday)).toEqual(['2026-11-16']);
    expect(weekChoices('2020-01-01', '2030-01-01')).toHaveLength(120);
  });
});
