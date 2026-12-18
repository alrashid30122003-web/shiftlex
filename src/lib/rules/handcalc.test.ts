// Hand-calculated scenarios for the thesis evaluation (Chapter 4 and its appendix), written 18 Dec 2026 after the
// supervisor asked for test cases designed apart from the existing tests, with the expected results worked out by hand
// from the Labour Code before the engine is run. Each scenario says in a comment how the expected value was calculated.
// They focus on what is easiest to get wrong: unpaid breaks, shifts across midnight, night hours, rolling seven-day
// windows that cross calendar weeks, rest periods and the exact limits (12 h, 52 h, 60 h, 11 h, 35 h, 7 days, 48 h).
// Dates: November 2026 has no public holiday after the 2nd; 24 and 25 December 2026 are public holidays.
import { describe, expect, it } from 'vitest';
import { checkAverage, checkChange, checkPublish, checkWorker, hours, nightMinutes, type Violation, type WorkShift } from './rules';

let n = 0;
// a shift of worker W; kind 'planned' at 1× unless told otherwise; brk = unpaid break in minutes
const sh = (day: string, start: string, end: string, brk = 0, kind = 'planned', rate = 1): WorkShift =>
  ({ id: `s${++n}`, worker_id: 'W', day, start_time: start, end_time: end, kind, rate, station_id: 'K', break_minutes: brk });
const nov = (d: number) => `2026-11-${String(d).padStart(2, '0')}`;
const only = (list: Violation[]) => list.map((x) => `${x.rule}:${x.level}`);

describe('Hand-calculated scenarios', () => {
  it('H1 working time of a shift: the unpaid break is not working time (R1, Art. 114(2), 122(1))', () => {
    // 10:00–22:00 = 12 h at work, minus 60 min break = 11 h            -> within 12 h
    // 08:00–21:00 = 13 h at work, minus 30 min break = 12.5 h          -> R1, 12.5 h
    // 09:00–21:00 = 12 h, no break = 12 h exactly                      -> within (the limit is "not more than 12 h")
    expect(hours(sh(nov(16), '10:00', '22:00', 60))).toBe(11);
    expect(only(checkWorker([sh(nov(16), '10:00', '22:00', 60)]))).toEqual([]);
    const r = checkWorker([sh(nov(16), '08:00', '21:00', 30)]);
    expect(only(r)).toEqual(['R1:error']);
    expect(r[0].message).toContain('12.5 h shift');
    expect(only(checkWorker([sh(nov(16), '09:00', '21:00')]))).toEqual([]);
  });

  it('H2 a night shift across midnight: hours, night hours and the rest after it (R6, R11, Art. 117, 122(2))', () => {
    // Fri 20 Nov 22:00 – Sat 21 Nov 06:00 = 8 h, all of it between 22:00 and 06:00 -> 8 night hours
    // paid 1× -> R11 warning (at least 1.5× for night hours); paid 1.5× -> nothing
    // 18:00–02:00 -> 22:00–02:00 = 4 night hours
    // next shift Sat 16:00: rest 06:00 -> 16:00 = 10 h < 11 h -> R6; next shift Sat 17:00: rest 11 h -> fine
    const night = sh(nov(20), '22:00', '06:00');
    expect(hours(night)).toBe(8);
    expect(nightMinutes(night) / 60).toBe(8);
    expect(nightMinutes(sh(nov(20), '18:00', '02:00')) / 60).toBe(4);
    const r = checkWorker([night]);
    expect(only(r)).toEqual(['R11:warning']);
    expect(r[0].message).toContain('8 night hour(s)');
    expect(only(checkWorker([sh(nov(20), '22:00', '06:00', 0, 'planned', 1.5)]))).toEqual([]);
    const rest = checkWorker([sh(nov(20), '22:00', '06:00', 0, 'planned', 1.5), sh(nov(21), '16:00', '22:00')]);
    expect(only(rest)).toEqual(['R6:error']);
    expect(rest[0].message).toContain('only 10 h rest');
    expect(only(checkWorker([sh(nov(20), '22:00', '06:00', 0, 'planned', 1.5), sh(nov(21), '17:00', '22:00')]))).toEqual([]);
  });

  it('H3 a seven-day window across two calendar weeks (R2, Art. 115(3))', () => {
    // Thu 12 – Mon 16 Nov, five shifts 10:00–22:00 with a 60 min break = 5 × 11 h = 55 h
    // calendar week Mon 9 – Sun 15: Thu–Sun = 44 h; week Mon 16 – Sun 22: 11 h -> neither week is above 52 h
    // the windows that hold all five shifts start on Tue 10, Wed 11 or Thu 12; the first one is reported:
    // Tue 10 – Mon 16, 55 h > 52 h -> R2. Rest between shifts 12 h, 5 days in a row, 55 h ≤ 60 h -> nothing else
    const r = checkWorker([12, 13, 14, 15, 16].map((d) => sh(nov(d), '10:00', '22:00', 60)));
    expect(only(r)).toEqual(['R2:error']);
    expect(r[0].message).toContain('55 h planned');
    expect(r[0].days).toEqual([nov(10), nov(16)]);
  });

  it('H4 the limit of 52 planned hours exactly (R2)', () => {
    // Mon 16 – Thu 19: 4 × 11 h = 44 h; Fri 20 10:00–18:00 = 8 h -> 52 h = the limit -> fine
    // Fri 20 10:00–18:30 = 8.5 h -> 52.5 h -> R2
    const week = [16, 17, 18, 19].map((d) => sh(nov(d), '10:00', '22:00', 60));
    expect(only(checkWorker([...week, sh(nov(20), '10:00', '18:00')]))).toEqual([]);
    const r = checkWorker([...week, sh(nov(20), '10:00', '18:30')]);
    expect(only(r)).toEqual(['R2:error']);
    expect(r[0].message).toContain('52.5 h planned');
  });

  it('H5 daily rest of 11 hours exactly, and two shifts at the same time (R6, R8, Art. 122(2), 115(4))', () => {
    // Mon 16 ends 22:00; Tue 17 starts 09:00 -> 11 h rest = the limit -> fine; starts 08:30 -> 10.5 h -> R6
    // Mon 16 10:00–22:00 and Mon 16 20:00–23:00 overlap by 2 h -> R8
    // (the first hand calculation expected R8 only; the engine also warned R11, rightly: 22:00–23:00 of the second
    // shift is a night hour paid 1×. The expectation was corrected, the engine was not changed.)
    expect(only(checkWorker([sh(nov(16), '10:00', '22:00', 60), sh(nov(17), '09:00', '21:00', 60)]))).toEqual([]);
    const r = checkWorker([sh(nov(16), '10:00', '22:00', 60), sh(nov(17), '08:30', '21:00', 60)]);
    expect(only(r)).toEqual(['R6:error']);
    expect(r[0].message).toContain('only 10.5 h rest');
    expect(only(checkWorker([sh(nov(16), '10:00', '22:00', 60), sh(nov(16), '20:00', '23:00')]))).toEqual(['R11:warning', 'R8:error']);
  });

  it('H6 uninterrupted weekly rest of 35 hours (R7, Art. 122(2))', () => {
    // Mon 16 – Sat 21 16:00–22:00 (6 h), Mon 23 06:00–12:00, Tue 24 – Sat 28 16:00–22:00
    // rests: 18 h between the evening shifts; Sat 21 22:00 -> Mon 23 06:00 = 32 h; Mon 23 12:00 -> Tue 24 16:00 = 28 h
    // a window that starts on Tue 17 … Sat 21 lies between the first and the last shift, so its longest rest is 32 h
    // < 35 h -> R7, first such window Tue 17 – Mon 23. (Windows that reach before the first or after the last shift
    // contain an unknown, open rest and are not counted.) 6 days in every window, 36 h -> nothing else.
    const evening = (d: number) => sh(nov(d), '16:00', '22:00');
    const r = checkWorker([...[16, 17, 18, 19, 20, 21].map(evening), sh(nov(23), '06:00', '12:00'), ...[24, 25, 26, 27, 28].map(evening)]);
    expect(only(r)).toEqual(['R7:error']);
    expect(r[0].message).toContain('longest rest only 32 h');
    expect(r[0].days).toEqual([nov(17), nov(23)]);
    // Mon 23 09:00–15:00 instead: Sat 21 22:00 -> Mon 23 09:00 = 35 h = the limit -> fine
    expect(only(checkWorker([...[16, 17, 18, 19, 20, 21].map(evening), sh(nov(23), '09:00', '15:00'), ...[24, 25, 26, 27, 28].map(evening)]))).toEqual([]);
  });

  it('H7 seven working days in a row (R5, Art. 114(4))', () => {
    // Mon 16 – Sun 22 every day 10:00–16:00 = 7 days in one window > 6 -> R5 (7 × 6 h = 42 h, rests 18 h)
    const r = checkWorker([16, 17, 18, 19, 20, 21, 22].map((d) => sh(nov(d), '10:00', '16:00')));
    expect(only(r)).toEqual(['R5:error']);
    expect(r[0].message).toContain('7 working days in 7');
  });

  it('H8 all hours with replacement shifts above 60 (R3, Art. 114(2))', () => {
    // planned Mon 16 – Thu 19: 4 × 11 h = 44 h (R2 counts these only: fine)
    // replacement Fri 20 10:00–22:00 −60 min = 11 h and Sat 21 10:00–18:00 = 8 h, both paid 2×
    // all hours 44 + 11 + 8 = 63 h > 60 -> R3; the first window that holds Mon 16 – Sat 21 is Sun 15 – Sat 21
    const r = checkWorker([...[16, 17, 18, 19].map((d) => sh(nov(d), '10:00', '22:00', 60)),
      sh(nov(20), '10:00', '22:00', 60, 'cover', 2), sh(nov(21), '10:00', '18:00', 0, 'cover', 2)]);
    expect(only(r)).toEqual(['R3:error']);
    expect(r[0].message).toContain('63 h in 7 days');
    expect(r[0].days).toEqual([nov(15), nov(21)]);
  });

  it('H9 pay on a public holiday and for an extra shift (R10, Art. 144)', () => {
    // Thu 24 Dec 2026 is a public holiday (Christmas Eve): paid 1× -> R10; paid 2× -> fine
    // a replacement shift on an ordinary day paid 1.5× -> R10 (at least 2×)
    expect(only(checkWorker([sh('2026-12-24', '10:00', '22:00', 60)]))).toEqual(['R10:error']);
    expect(only(checkWorker([sh('2026-12-24', '10:00', '22:00', 60, 'planned', 2)]))).toEqual([]);
    expect(only(checkWorker([sh(nov(18), '10:00', '22:00', 60, 'cover', 1.5)]))).toEqual(['R10:error']);
  });

  it('H10 notice of a change counted in working days over Christmas (R12, Art. 115(2))', () => {
    // change made Wed 23 Dec for Mon 28 Dec: working days from the 23rd up to the 28th = Wed 23 only
    // (24 and 25 Dec are public holidays, 26–27 Dec a weekend) -> 1 < 2 -> warning; without a reason -> also an error
    // the same change made Mon 21 Dec: Mon 21, Tue 22, Wed 23 = 3 working days -> fine
    expect(only(checkChange('2026-12-23', '2026-12-28', 'Colleague is sick', true))).toEqual(['R12:warning']);
    expect(only(checkChange('2026-12-23', '2026-12-28', '', true))).toEqual(['R12:error', 'R12:warning']);
    expect(only(checkChange('2026-12-21', '2026-12-28', 'Colleague is sick', true))).toEqual([]);
  });

  it('H11 announcing the week 7 days ahead, counted in Lithuanian time (R12, Art. 115(2))', () => {
    // week starting Mon 26 Oct 2026; Lithuania is UTC+3 until 25 Oct
    // sent Mon 19 Oct 10:00 -> 7 days -> fine; sent Tue 20 Oct 10:00 -> 6 days -> warning
    // sent Sun 18 Oct 22:30 UTC = Mon 19 Oct 01:30 in Lithuania -> 7 days -> fine (a UTC date would give 8 or a wrong day)
    expect(only(checkPublish(new Date('2026-10-19T07:00:00Z'), '2026-10-26'))).toEqual([]);
    expect(only(checkPublish(new Date('2026-10-20T07:00:00Z'), '2026-10-26'))).toEqual(['R12:warning']);
    expect(only(checkPublish(new Date('2026-10-18T22:30:00Z'), '2026-10-26'))).toEqual([]);
  });

  it('H12 average week over a month (R4, Art. 114(1))', () => {
    // November 2026 = 30 days = 30 / 7 = 4.2857 weeks
    // 21 shifts of 10 h = 210 h -> 210 / 4.2857 = 49.0 h > 48 -> R4; 20 shifts = 200 h -> 46.7 h -> fine
    const days = Array.from({ length: 21 }, (_, i) => sh(nov(i + 2), '08:00', '18:00'));
    const r = checkAverage(days, nov(1), nov(30));
    expect(only(r)).toEqual(['R4:error']);
    expect(r[0].message).toContain('average 49 h a week');
    expect(only(checkAverage(days.slice(0, 20), nov(1), nov(30)))).toEqual([]);
  });
});
