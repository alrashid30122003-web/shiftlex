// The worker's own page: the next shift, and the label "Changed by … on …" for shifts a manager changed after the
// week was sent to workers. The database tests run as the real demo users inside one transaction that is undone.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { changedOn, nextShift } from './worker';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

const sh = (day: string, start = '10:00:00', end = '22:00:00', kind = 'planned') => ({ day, start_time: start, end_time: end, kind });

describe('the next shift', () => {
  const week = [sh('2026-10-27'), sh('2026-10-29'), sh('2026-10-30'), sh('2026-11-02')];
  it('before work today: today’s shift', () => {
    expect(nextShift(week, '2026-10-29', '08:00')).toEqual({ shift: week[1], when: 'today' });
  });
  it('during the shift: "now"; after it has ended: tomorrow’s shift', () => {
    expect(nextShift(week, '2026-10-29', '10:00')).toEqual({ shift: week[1], when: 'now' });
    expect(nextShift(week, '2026-10-29', '21:59')).toEqual({ shift: week[1], when: 'now' });
    expect(nextShift(week, '2026-10-29', '22:00')).toEqual({ shift: week[2], when: 'tomorrow' });
  });
  it('on a day off: the next working day, however far away', () => {
    expect(nextShift(week, '2026-10-28', '12:00')).toEqual({ shift: week[1], when: 'tomorrow' });
    expect(nextShift(week, '2026-10-31', '12:00')).toEqual({ shift: week[3], when: 'later' });
  });
  it('sick days, leave days and removed shifts are not the next shift', () => {
    const mixed = [sh('2026-10-29', '10:00:00', '22:00:00', 'sick'), sh('2026-10-30', '10:00:00', '22:00:00', 'leave'), sh('2026-10-31', '10:00:00', '22:00:00', 'cover')];
    expect(nextShift(mixed, '2026-10-29', '08:00')?.shift).toBe(mixed[2]);
  });
  it('a night shift that began yesterday is still "now" until it ends', () => {
    const night = [sh('2026-10-28', '22:00:00', '06:00:00'), sh('2026-10-30')];
    expect(nextShift(night, '2026-10-29', '03:00')).toEqual({ shift: night[0], when: 'now' });
    expect(nextShift(night, '2026-10-29', '06:00')).toEqual({ shift: night[1], when: 'tomorrow' });
  });
  it('nothing planned: no next shift', () => {
    expect(nextShift(week, '2026-11-03', '08:00')).toBeNull();
    expect(nextShift([], '2026-10-29', '08:00')).toBeNull();
  });
  it('the day of a change is written as "28 Oct" (Vilnius time)', () => {
    expect(changedOn('2026-10-28T06:00:00Z')).toBe('28 Oct');
    expect(changedOn(new Date('2026-10-28T23:30:00Z'))).toBe('29 Oct');   // 01:30 in Vilnius is already the next day
  });
});

// switch the person the database thinks is asking (as the website does at the start of each request)
async function as(q: Q, email: string) {
  const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await q("select set_config('app.user_id', $1, true)", [id]);
  return id as string;
}
async function scene(work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => { await work(q); throw new Error('undo'); })).rejects.toThrow('undo');
}
// Eglė's (B-002) last ordinary shift of the demo week 26 Oct – 1 Nov, which was sent to workers
const egleShift = async (q: Q) => (await q<{ id: string; day: string; worker_id: string; station_id: string }>(
  `select id, day::text as day, worker_id, station_id from v_shifts
   where worker_code = 'B-002' and kind = 'planned' and day between '2026-10-26' and '2026-11-01' order by day desc limit 1`))[0];
const mine = (q: Q, id: string) => q('select changed_by, changed_at from v_shifts where id = $1', [id]);
const removed = async (q: Q) => (await q("select o_day::text as day, o_by, o_at from my_removed_days('2026-10-26', '2026-11-01')")).map((r) => `${r.day} ${r.o_by}`);

describe('a shift changed after the week was sent to workers', () => {
  it('new hours set by the manager: the worker’s shift carries the manager’s name and the time', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const s = await egleShift(q);
      expect((await mine(q, s.id))[0].changed_by).toBeNull();   // nothing changed yet
      await q("update shifts set start_time = '12:00' where id = $1", [s.id]);
      await as(q, 'egle@demo.shiftlex.lt');
      const [row] = await mine(q, s.id);
      expect(row.changed_by).toBe('Roberta');
      expect(row.changed_at).toEqual((await q('select app_now() as t'))[0].t);   // by the site's clock
      expect(await removed(q)).toEqual([]);
    });
  });

  it('a change that only touches the note is not a change for the worker', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const s = await egleShift(q);
      await q("update shifts set note = 'only a note' where id = $1", [s.id]);
      expect((await mine(q, s.id))[0].changed_by).toBeNull();
    });
  });

  it('a week that was not sent yet can be changed without any label', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const s = await egleShift(q);
      const [added] = await q("insert into shifts (station_id, worker_id, day) values ($1, $2, '2027-03-03') returning id", [s.station_id, s.worker_id]);
      await q("update shifts set start_time = '12:00' where id = $1", [added.id]);
      expect((await mine(q, added.id))[0].changed_by).toBeNull();
    });
  });

  it('what the worker does herself (reporting sick) is not "changed by the manager"', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const s = await egleShift(q);
      await as(q, 'egle@demo.shiftlex.lt');
      await q('select report_sick($1)', [s.id]);
      expect((await q('select kind, changed_by from v_shifts where id = $1', [s.id]))[0]).toEqual({ kind: 'sick', changed_by: null });
    });
  });

  it('a shift given to a colleague: the colleague sees the label, the first worker is told the day is gone, nobody else is', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const s = await egleShift(q);
      const [other] = await q(`select w.id, w.code from v_workers w where w.branch = 'B' and w.status = 'active' and w.id <> $1
                               and not exists (select 1 from v_shifts x where x.worker_id = w.id and x.day between $2::date - 1 and $2::date + 1) order by w.code limit 1`, [s.worker_id, s.day]);
      await q('update shifts set worker_id = $1 where id = $2', [other.id, s.id]);
      expect(await removed(q)).toEqual([]);                      // a manager has no "own" days

      await as(q, 'egle@demo.shiftlex.lt');
      expect(await mine(q, s.id)).toEqual([]);                   // the shift is not hers any more: she cannot read it
      expect(await removed(q)).toEqual([`${s.day} Roberta`]);    // but she is told that the day was taken away

      await as(q, `${other.code.toLowerCase()}@demo.shiftlex.lt`);
      expect((await mine(q, s.id))[0].changed_by).toBe('Roberta');
      expect(await removed(q)).toEqual([]);

      const third = ['B-001', 'B-003'].find((c) => c !== other.code)!;
      await as(q, `${third.toLowerCase()}@demo.shiftlex.lt`);    // a third worker learns nothing about it
      expect(await mine(q, s.id)).toEqual([]);
      expect(await removed(q)).toEqual([]);
    });
  });

  it('a shift removed by the manager: the worker is told the day is gone', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const s = await egleShift(q);
      await q("update shifts set kind = 'cancelled', note = 'Removed by hand' where id = $1", [s.id]);
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await mine(q, s.id)).toEqual([]);
      expect(await removed(q)).toEqual([`${s.day} Roberta`]);
    });
  });
});
