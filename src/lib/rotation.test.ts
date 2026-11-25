// Tests for work patterns and the date helpers. Run: npm test
import { describe, expect, it, vi } from 'vitest';
import { dayLabel, isoWeek, mondayOf, weekDays } from './dates';
import { breakMinutes, coverage, cycleWeek, generateWeek, patternReport, type BreakRule, type Pattern, type PatternDay, longWeekParity, startWeekLabel, weekName } from './rotation';

// Database tests wait their turn while all test files run at once (each alone takes about 1 s), so they get
// 30 seconds instead of vitest's 5, like the other database test files.
vi.setConfig({ testTimeout: 30_000 });

// build a pattern from a short text per week: 7 characters, W = work (default times), - = rest; or explicit times
const W = (s = '10:00', e = '22:00'): PatternDay => ({ start: s, end: e });
const weeks = (...rows: string[]) => rows.flatMap((r) => [...r].map((c) => (c === 'W' ? W() : null)));
const pattern = (name: string, anchor: string, days: PatternDay[]): Pattern => ({ id: name, name, weeks: days.length / 7, days, anchor });

const first = pattern('4/3 first', '2026-10-26', weeks('WWWW---', 'WWW----'));
const second = pattern('4/3 second', '2026-10-26', weeks('----WWW', '---WWWW'));
const longShort = pattern('long/short', '2026-11-02', weeks('WW--WWW', '--WW---'));
const no: { breaks: BreakRule; closedOnHolidays: boolean } = { breaks: null, closedOnHolidays: false };
const days = (ws: { day: string }[]) => ws.map((s) => dayLabel(s.day));
const gen = (p: Pattern, startWeek: number, monday: string, opts = no) =>
  generateWeek([{ id: 'x', station_id: 'GR', pattern_id: p.id, pattern_week: startWeek }], [p], monday, opts);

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

describe('the 4/3 rotation as two patterns (branch B)', () => {
  it('week 44: slot 1 Mon–Thu, slot 2 Fri–Sun (Sun 1 Nov is a holiday: 2×)', () => {
    expect(days(gen(first, 1, '2026-10-26'))).toEqual(['Mon 26', 'Tue 27', 'Wed 28', 'Thu 29']);
    const sunday = gen(second, 1, '2026-10-26');
    expect(days(sunday)).toEqual(['Fri 30', 'Sat 31', 'Sun 1 Nov']);
    expect(sunday[2].rate).toBe(2);
  });
  it('week 45: Thursday moves to slot 2, and the cycle goes on alternating (also across new year)', () => {
    expect(days(gen(first, 1, '2026-11-02'))).toEqual(['Mon 2', 'Tue 3', 'Wed 4']);
    expect(days(gen(second, 1, '2026-11-02'))).toEqual(['Thu 5', 'Fri 6', 'Sat 7', 'Sun 8']);
    expect(cycleWeek(first, 1, '2027-01-04')).not.toBe(cycleWeek(first, 1, '2026-12-28'));
  });
  it('both halves average 42 h and are legal', () => {
    expect(patternReport(first, null)).toMatchObject({ average: 42, problems: [] });
    expect(patternReport(second, null)).toMatchObject({ average: 42, problems: [] });
  });
});

describe('long / short weeks (one pattern, the partner starts in week 2)', () => {
  it('long week Mon, Tue, Fri, Sat, Sun; short week Wed, Thu; the partner does the opposite', () => {
    expect(days(gen(longShort, 1, '2026-11-09'))).toEqual(['Wed 11', 'Thu 12']);   // anchor 2 Nov: week 1 is the long one, so 9 Nov is short
    expect(days(gen(longShort, 2, '2026-11-09'))).toEqual(['Mon 9', 'Tue 10', 'Fri 13', 'Sat 14', 'Sun 15']);
    expect(coverage(longShort, [1, 2])).toEqual([[], []]);   // together they cover every day of both weeks
  });
  it('with 12 h shifts the long week breaks the law; with 2 h unpaid breaks it is legal', () => {
    const plain = patternReport(longShort, null);
    expect(plain.problems.map((v) => v.rule)).toContain('R2');
    expect(plain.problems.find((v) => v.rule === 'R2')!.message).toContain('60 h planned in 7 days');
    const withBreaks = patternReport(longShort, [{ over: 5, minutes: 60 }, { over: 10, minutes: 120 }]);
    expect(withBreaks.problems).toEqual([]);
    expect(withBreaks.perWeek).toEqual([50, 20]);
  });
});

describe('the kitchen example (times by weekday, unpaid breaks)', () => {
  const kitchen = pattern('kitchen', '2026-11-02', [
    null, W('09:00', '21:30'), W('09:00', '21:30'), null, null, W('09:00', '22:00'), W('09:00', '21:30'),
    W('09:00', '21:30'), null, null, W('09:00', '21:30'), W('09:00', '23:00'), null, null]);
  const breaks = [{ over: 5, minutes: 60 }, { over: 10, minutes: 120 }];
  it('unpaid break: 1 h over 5 h, 2 h over 10 h, nothing up to 5 h', () => {
    expect(breakMinutes(breaks, '09:00', '23:00')).toBe(120);
    expect(breakMinutes(breaks, '09:00', '17:00')).toBe(60);
    expect(breakMinutes(breaks, '18:00', '22:00')).toBe(0);
  });
  it('the shifts carry their own times and breaks; 09:00–23:00 counts as 12 h, so R1 is fine', () => {
    const fri = gen(kitchen, 1, '2026-11-09', { breaks, closedOnHolidays: false }).find((s) => s.day === '2026-11-13')!;
    expect(fri).toMatchObject({ start_time: '09:00', end_time: '23:00', break_minutes: 120 });
  });
  it('a 7-day window can reach 54.5 h (Sat–Fri), over 52 h — although no calendar week has more than 4 days', () => {
    const r = patternReport(kitchen, breaks);
    expect(r.perWeek).toEqual([42.5, 33]);
    expect(r.problems.find((v) => v.rule === 'R2')!.message).toContain('54.5 h planned in 7 days');
  });
  it('closed on public holidays: no shift on 1 and 2 November', () => {
    const p = pattern('every day', '2026-10-26', weeks('WWWWWWW'));
    expect(days(gen(p, 1, '2026-10-26', { breaks: null, closedOnHolidays: true }))).not.toContain('Sun 1 Nov');
  });
});

describe('reserves', () => {
  it('a worker without a station or a pattern gets no shifts', () => {
    expect(generateWeek([{ id: 'B-019', station_id: null, pattern_id: first.id, pattern_week: 1 }], [first], '2026-11-02', no)).toEqual([]);
    expect(generateWeek([{ id: 'B-019', station_id: 'GR', pattern_id: null, pattern_week: 1 }], [first], '2026-11-02', no)).toEqual([]);
  });
});

describe('Long week in even or odd weeks (how the Staff page says a person’s place in the pattern)', () => {
  const D = { start: '10:00', end: '22:00' };
  const longShort = { weeks: 2, anchor: '2026-11-02', days: [D, D, null, null, D, D, D, null, null, D, D, null, null, null] };   // week 1 long (5 days), week 2 short
  it('the person who starts in week 1 has long weeks in odd weeks this November, the partner in even weeks', () => {
    // Mon 16 Nov 2026 is calendar week 47: a long week for start week 1
    expect(longWeekParity(longShort, 1, '2026-11-16')).toBe('odd');
    expect(longWeekParity(longShort, 2, '2026-11-16')).toBe('even');
    expect(startWeekLabel(longShort, 2, '2026-11-18')).toBe('long week in even weeks');
  });
  it('2026 has 53 calendar weeks, so in January the same people swap between even and odd — the label follows the calendar', () => {
    expect(longWeekParity(longShort, 1, '2027-01-11')).toBe('even');           // week 2 of 2027 is a long week for start week 1
  });
  it('patterns without a long week keep the plain wording', () => {
    const even = { weeks: 2, anchor: '2026-11-02', days: [D, null, D, null, D, null, null, null, D, null, D, null, D, null] };
    expect(startWeekLabel(even, 2, '2026-11-16')).toBe('starts week 2');
    expect(startWeekLabel({ weeks: 1, anchor: '2026-11-02', days: [D, D, D, D, D, null, null] }, 1, '2026-11-16')).toBe('the same every week');
    expect(startWeekLabel(undefined, 2, '2026-11-16')).toBe('starts week 2');
  });
});

describe('the name of a person’s week on the schedule', () => {
  it('long / short weeks are called that, for the week that is shown', () => {
    expect(weekName(longShort, 1, '2026-11-02')).toBe('long week');      // week 45: the person who started in week 1
    expect(weekName(longShort, 2, '2026-11-02')).toBe('short week');     // … and the partner
    expect(weekName(longShort, 1, '2026-10-26')).toBe('short week');     // a week earlier it is the other way round
    expect(weekName(longShort, 2, '2026-11-12')).toBe('long week');      // any day of the week gives the week's name
  });
  it('other cycles say which week of the cycle it is; a pattern that never changes says nothing', () => {
    const three = pattern('three', '2026-11-02', weeks('WWWWW--', 'WWWWW--', '-------'));
    expect(weekName(three, 1, '2026-11-09')).toBe('week 2 of 3');
    expect(weekName(pattern('same', '2026-11-02', weeks('WWWWW--')), 1, '2026-11-09')).toBeNull();
    expect(weekName(undefined, 1, '2026-11-09')).toBeNull();
  });
});

