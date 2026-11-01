// The 4/3 pair rotation: turns "who is in which station and slot" into the shifts of one week.
// Even ISO week: slot 1 works Mon–Thu (48 h), slot 2 Fri–Sun (36 h). Odd week: slot 1 Mon–Wed, slot 2 Thu–Sun.
// Thursday moves between them, so both average 42 h and no 7 days ever exceed 52 h (Labour Code Art. 115(3)).
// Note: a year with 53 ISO weeks (2026) is followed by week 1, so two odd weeks come in a row; the rules engine (step 3) checks the result.
import { HOLIDAYS, isoDow, isoWeek, weekDays } from './dates';

export type RotaWorker = { id: string; station_id: string | null; pair_slot: number | null };
export type NewShift = { station_id: string; worker_id: string; day: string; rate: number };

export function worksOn(slot: number, day: string): boolean {
  const lastDayOfSlot1 = isoWeek(day) % 2 === 0 ? 4 : 3; // Thu in even weeks, Wed in odd weeks
  const slot1 = isoDow(day) <= lastDayOfSlot1;
  return slot === 1 ? slot1 : !slot1;
}

// All shifts of the week starting on `monday`. Workers without a station or slot (reserves) get none.
// Public holidays are paid 2× (Art. 144(2)).
export function weekShifts(workers: RotaWorker[], monday: string): NewShift[] {
  return workers
    .filter((w) => w.station_id && w.pair_slot)
    .flatMap((w) => weekDays(monday)
      .filter((day) => worksOn(w.pair_slot!, day))
      .map((day) => ({ station_id: w.station_id!, worker_id: w.id, day, rate: HOLIDAYS.has(day) ? 2.0 : 1.0 })));
}
