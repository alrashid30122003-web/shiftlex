// One test (or more) per Labour Code rule, then the demo story. Run: npm test
import { describe, expect, it } from 'vitest';
import { generateWeek, type Pattern } from '../rotation';

// the 4/3 rotation as two patterns (as branches B and C have it): slot 1 starts Mon–Thu, slot 2 Fri–Sun in week 44
const d = { start: '10:00', end: '22:00' };
const first: Pattern = { id: 'first', name: '4/3 first', weeks: 2, anchor: '2026-10-26', days: [d, d, d, d, null, null, null, d, d, d, null, null, null, null] };
const second: Pattern = { id: 'second', name: '4/3 second', weeks: 2, anchor: '2026-10-26', days: [null, null, null, null, d, d, d, null, null, null, d, d, d, d] };
const weekShifts = (people: { id: string; station_id: string; slot: number }[], monday: string) =>
  generateWeek(people.map((p) => ({ id: p.id, station_id: p.station_id, pattern_id: p.slot === 1 ? 'first' : 'second', pattern_week: 1 })),
    [first, second], monday, { breaks: null, closedOnHolidays: false });
import { checkAll, checkAverage, checkChange, checkPublish, checkWorker, suggestSwap, tryMove, type WorkShift } from './rules';

// a shift for worker w on day d, 10:00–22:00 planned at 1× unless told otherwise
const sh = (w: string, day: string, start = '10:00', end = '22:00', kind = 'planned', rate = 1): WorkShift =>
  ({ id: `${w}-${day}`, worker_id: w, day, start_time: start, end_time: end, kind, rate, station_id: 'FR' });
const rules = (shifts: WorkShift[]) => checkWorker(shifts).map((x) => x.rule);
const oct = (d: number) => `2026-10-${String(d).padStart(2, '0')}`;

describe('R1 max shift 12 h (Art. 114(2))', () => {
  it('12 h is fine, 13 h is not', () => {
    expect(rules([sh('L', oct(26))])).toEqual([]);
    expect(rules([sh('L', oct(26), '09:00', '22:00')])).toEqual(['R1']);
  });
});

describe('R2 max 52 planned hours in any 7 days (Art. 115(3))', () => {
  it('4 shifts (48 h) pass, 5 shifts (60 h) fail', () => {
    expect(rules([26, 27, 28, 29].map((d) => sh('L', oct(d))))).toEqual([]);
    const r = checkWorker([26, 27, 28, 29, 30].map((d) => sh('L', oct(d))));
    expect(r.map((x) => x.rule)).toEqual(['R2']);
    expect(r[0].message).toContain('60 h planned');
  });
  it('is a rolling window, not the calendar week: Thu–Sun + Mon–Wed is also caught', () => {
    // Thu 22 – Sun 25 (48 h) plus Mon 26 (12 h) = 60 h in the 7 days 22–28 Oct, though no calendar week has more than 48
    expect(rules([22, 23, 24, 25, 26].map((d) => sh('L', oct(d))))).toContain('R2');
  });
});

describe('R3 absolute 60 h incl. overtime (Art. 114(2))', () => {
  it('48 planned + 24 overtime (cover, 2×) = 72 h fails R3 but not R2', () => {
    const shifts = [...[26, 27, 28, 29].map((d) => sh('L', oct(d))), sh('L', oct(30), '10:00', '22:00', 'cover', 2), sh('L', oct(31), '10:00', '22:00', 'cover', 2)];
    expect(rules(shifts)).toEqual(['R3']);
  });
});

describe('R4 average week ≤ 48 h over the accounting period (Art. 114(1), 119(3))', () => {
  const days = (from: number, n: number) => Array.from({ length: n }, (_, i) => `2026-11-${String(from + i).padStart(2, '0')}`);
  it('the 4/3 rotation averages 42 h', () => {
    const shifts = weekShifts([{ id: 'L', station_id: 'FR', slot: 1 }], '2026-11-02').concat(weekShifts([{ id: 'L', station_id: 'FR', slot: 1 }], '2026-11-09'));
    expect(checkAverage(shifts.map((s) => sh('L', s.day)), '2026-11-02', '2026-11-15')).toEqual([]);
  });
  it('5 × 10 h every week = 50 h average fails', () => {
    const shifts = [...days(2, 5), ...days(9, 5)].map((d) => sh('L', d, '10:00', '20:00'));
    expect(checkAverage(shifts, '2026-11-02', '2026-11-15').map((x) => x.rule)).toEqual(['R4']);
  });
});

describe('R5 at most 6 working days in any 7 (Art. 114(4))', () => {
  it('7 short days in a row fail', () => {
    expect(rules([26, 27, 28, 29, 30, 31].map((d) => sh('L', oct(d), '10:00', '15:00')).concat(sh('L', '2026-11-01', '10:00', '15:00')))).toContain('R5');
  });
});

describe('R6 at least 11 h rest between shifts (Art. 122(2))', () => {
  it('22:00 → 06:00 is only 8 h', () => {
    expect(rules([sh('L', oct(26), '10:00', '22:00'), sh('L', oct(27), '06:00', '14:00')])).toEqual(['R6']);
  });
});

describe('R7 at least 35 h uninterrupted rest in any 7 days (Art. 122(2))', () => {
  const nov = (d: number) => `2026-11-${String(d).padStart(2, '0')}`;
  it('an ordinary Mon–Fri week passes (the weekend is the weekly rest)', () => {
    expect(rules([26, 27, 28, 29, 30].map((d) => sh('L', oct(d), '09:00', '18:00')))).toEqual([]);
  });
  it('6 days on, 1 day off, but the "day off" is only 28 h of rest: R7 fails while R5 (≤ 6 days) passes', () => {
    const shifts = [
      ...[3, 4, 5, 6, 7].map((d) => sh('L', nov(d), '10:00', '16:00')),
      sh('L', nov(8), '16:00', '02:00', 'planned', 1.5),                  // ends Mon 9 Nov 02:00
      sh('L', nov(10), '06:00', '12:00'),                                  // 28 h later
      ...[11, 12, 13, 14, 15].map((d) => sh('L', nov(d), '10:00', '16:00')),
    ];
    const r = rules(shifts);
    expect(r).toContain('R7');
    expect(r).not.toContain('R5');
  });
});

describe('R8 no two shifts at the same time', () => {
  it('two shifts that overlap', () => {
    expect(rules([sh('L', oct(26), '10:00', '18:00'), { ...sh('L', oct(26), '16:00', '22:00'), id: 'second' }])).toEqual(['R8']);
  });
  it('a shift starting when the last one ends is not R8 any more: 0 h of rest is too little rest (R6)', () => {
    expect(rules([sh('L', oct(26), '10:00', '18:00'), { ...sh('L', oct(26), '18:00', '22:00'), id: 'second' }])).toEqual(['R6']);
  });
});

describe('R10 public holiday / unscheduled rest day paid ≥ 2× (Art. 144(1–2))', () => {
  it('1 Nov at 1× fails, at 2× passes', () => {
    expect(rules([sh('L', '2026-11-01')])).toEqual(['R10']);
    expect(rules([sh('L', '2026-11-01', '10:00', '22:00', 'planned', 2)])).toEqual([]);
  });
  it('a cover shift on a rest day at 1× fails', () => {
    expect(rules([sh('L', oct(29), '10:00', '22:00', 'cover', 1)])).toEqual(['R10']);
  });
});

describe('R11 night work paid ≥ 1.5× (Art. 117, 144(3–4))', () => {
  it('18:00–02:00 at 1× fails, at 1.5× passes', () => {
    expect(rules([sh('L', oct(26), '18:00', '02:00')])).toEqual(['R11']);
    expect(rules([sh('L', oct(26), '18:00', '02:00', 'planned', 1.5)])).toEqual([]);
  });
});

describe('R12 announced 7 days ahead, changes with reason + 2 working days (Art. 115(2))', () => {
  it('publishing', () => {
    expect(checkPublish(new Date('2026-10-19T09:00:00+03:00'), '2026-10-26')).toEqual([]);
    expect(checkPublish(new Date('2026-11-01T12:00:00+02:00'), '2026-11-02')[0].level).toBe('warning');
  });
  it('changing a published week', () => {
    expect(checkChange('2026-10-28', '2026-10-30', 'Laima asked', true)).toEqual([]);        // Wed for Fri: Wed + Thu = 2 working days
    expect(checkChange('2026-10-28', '2026-10-30', '', true).map((x) => x.level)).toEqual(['error']);
    expect(checkChange('2026-10-28', '2026-10-29', 'x', true).map((x) => x.level)).toEqual(['warning']);
    expect(checkChange('2026-10-28', '2026-10-29', '', false)).toEqual([]);                   // drafts change freely
  });
});

describe('the demo story: Paulius’s Friday to Laima (branch B, potato fryer, week 44)', () => {
  const week44 = weekShifts([{ id: 'Laima', station_id: 'FR', slot: 1 }, { id: 'Paulius', station_id: 'FR', slot: 2 }], '2026-10-26')
    .map((s) => ({ ...sh(s.worker_id, s.day, '10:00', '22:00', 'planned', s.rate), station_id: s.station_id }));
  const range = { from: '2026-10-26', to: '2026-11-01' };

  it('the generated week 44 passes every rule', () => {
    expect(checkAll(week44, range)).toEqual([]);
  });
  it('moving Friday 30 to Laima turns red: 60 h in 7 days, Art. 115(3)', () => {
    const r = tryMove(week44, 'Paulius-2026-10-30', 'Laima', range);
    expect(r.map((x) => x.rule)).toEqual(['R2']);
    expect(r[0].message).toContain('Art. 115(3)');
  });
  it('the suggested swap is Laima’s Wednesday to Paulius, and then everything is green', () => {
    const give = suggestSwap(week44, 'Paulius-2026-10-30', 'Laima', '2026-10-28');
    expect(give?.day).toBe('2026-10-28');
    const swapped = week44.map((s) => (s.id === 'Paulius-2026-10-30' ? { ...s, worker_id: 'Laima' } : s.id === give!.id ? { ...s, worker_id: 'Paulius' } : s));
    expect(checkAll(swapped, range)).toEqual([]);
  });
});
