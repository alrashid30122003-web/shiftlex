// Tests for the 4/3 rotation and the date helpers. Run: npm test
import { describe, expect, it } from 'vitest';
import { dayLabel, isoWeek, mondayOf, weekDays } from './dates';
import { weekShifts, worksOn } from './rotation';

const jonas = { id: 'B-001', station_id: 'B-GR', pair_slot: 1 };
const egle = { id: 'B-002', station_id: 'B-GR', pair_slot: 2 };
const days = (shifts: { day: string }[]) => shifts.map((s) => dayLabel(s.day));

describe('dates', () => {
  it('knows the demo weeks', () => {
    expect(isoWeek('2026-10-28')).toBe(44);
    expect(isoWeek('2026-11-02')).toBe(45);
    expect(mondayOf('2026-10-29')).toBe('2026-10-26');
    expect(weekDays('2026-10-26')[6]).toBe('2026-11-01');
  });
  it('handles the turn of the year (2026 has 53 ISO weeks)', () => {
    expect(isoWeek('2026-12-31')).toBe(53);
    expect(isoWeek('2027-01-04')).toBe(1);
  });
});

describe('4/3 rotation', () => {
  it('week 44 (even): Jonas Mon–Thu, Eglė Fri–Sun', () => {
    expect(days(weekShifts([jonas], '2026-10-26'))).toEqual(['Mon 26', 'Tue 27', 'Wed 28', 'Thu 29']);
    expect(days(weekShifts([egle], '2026-10-26'))).toEqual(['Fri 30', 'Sat 31', 'Sun 1 Nov']);
  });

  it('week 45 (odd): Thursday moves to Eglė', () => {
    expect(days(weekShifts([jonas], '2026-11-02'))).toEqual(['Mon 2', 'Tue 3', 'Wed 4']);
    expect(days(weekShifts([egle], '2026-11-02'))).toEqual(['Thu 5', 'Fri 6', 'Sat 7', 'Sun 8']);
  });

  it('every day exactly one of the pair works (station always covered once)', () => {
    for (let i = 0; i < 28; i++) {
      const day = weekDays('2026-10-26').concat(weekDays('2026-11-02'), weekDays('2026-11-09'), weekDays('2026-11-16'))[i];
      expect(Number(worksOn(1, day)) + Number(worksOn(2, day))).toBe(1);
    }
  });

  it('both workers average 42 h over two weeks (12 h shifts)', () => {
    const hours = (w: typeof jonas) => (weekShifts([w], '2026-10-26').length + weekShifts([w], '2026-11-02').length) * 12;
    expect(hours(jonas) / 2).toBe(42);
    expect(hours(egle) / 2).toBe(42);
  });

  it('public holidays are paid 2× (1 and 2 Nov)', () => {
    expect(weekShifts([egle], '2026-10-26').find((s) => s.day === '2026-11-01')?.rate).toBe(2);
    expect(weekShifts([jonas], '2026-11-02').find((s) => s.day === '2026-11-02')?.rate).toBe(2);
    expect(weekShifts([jonas], '2026-11-02').find((s) => s.day === '2026-11-03')?.rate).toBe(1);
  });

  it('a reserve worker without a station gets no shifts', () => {
    expect(weekShifts([{ id: 'B-019', station_id: null, pair_slot: null }], '2026-11-02')).toEqual([]);
  });
});
