// The manager's Schedule page made shorter (25 Nov 2026): the coverage row under the days, lending requests that are
// still in progress, the short week names, the menu at the top, Compact / Detailed remembered with the login, and
// LT / EN. Database scenes run as the real demo users and are undone at the end.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { coverage, isCurrent, lendingGroups, menuFor, shortRange } from './schedule-view';
import { SCHEDULE_TEXTS } from './schedule-texts';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

async function scene(email: string, work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => {
    const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
    const [{ id }] = await q('select user_for_session($1) as id', [token]);
    await q("select set_config('app.user_id', $1, true)", [id]);
    await work(q);
    throw new Error('undo');
  })).rejects.toThrow('undo');
}

const days = ['2026-10-26', '2026-10-27'];
const sh = (id: string, day: string, station: string, worker: string | null, kind = 'planned') => ({ id, day, station_id: station, worker_id: worker, kind });

describe('the row "People planned" under the days', () => {
  const stations = [{ id: 'gr' }, { id: 'fr' }];
  it('counts people against what each station needs, and goes orange when short', () => {
    const shifts = [sh('1', days[0], 'gr', 'a'), sh('2', days[0], 'fr', 'b'), sh('3', days[1], 'gr', 'a'), sh('4', days[1], 'fr', 'b', 'sick'), sh('5', days[1], 'fr', null)];
    const c = coverage(stations, shifts, days, () => 1, () => false);
    expect(c.map((x) => `${x.filled}/${x.needed}${x.short ? ' short' : ''}`)).toEqual(['2/2', '1/2 short']);   // sick and "nobody yet" are not people at work
  });
  it('does not let one station with too many hide another with too few', () => {
    const shifts = [sh('1', days[0], 'gr', 'a'), sh('2', days[0], 'gr', 'b'), sh('3', days[0], 'gr', 'c')];
    expect(coverage(stations, shifts, [days[0]], () => 1, () => false)[0]).toMatchObject({ filled: 1, needed: 2, short: true });
  });
  it('counts the person who takes over the rest of a day as the same place, and a closed holiday as nobody needed', () => {
    const shifts = [sh('1', days[0], 'gr', 'a'), sh('2', days[0], 'gr', 'b'), sh('3', days[0], 'fr', 'c')];
    expect(coverage(stations, shifts, [days[0]], (st) => (st === 'gr' ? 2 : 1), () => false, new Set(['2']))[0]).toMatchObject({ filled: 2, needed: 3, short: true });
    expect(coverage(stations, [], ['2026-11-01'], () => 1, (d) => d === '2026-11-01')[0]).toMatchObject({ closed: true, short: false, needed: 0 });
  });
});

describe('requests', () => {
  it('a lending request I approved that the worker has not answered is "in progress", not "already answered"', () => {
    const rows = [
      { id: 'a', status: 'pending', approved: true },    // waiting for the worker
      { id: 'b', status: 'accepted', approved: true },
      { id: 'c', status: 'refused', approved: false },
      { id: 'd', status: 'expired', approved: true },
    ];
    const g = lendingGroups(rows);
    expect(g.inProgress.map((r) => r.id)).toEqual(['a']);
    expect(g.answered.map((r) => r.id)).toEqual(['b', 'c', 'd']);
    expect(SCHEDULE_TEXTS.en.lentWaiting('Branch C')).toBe('lent to Branch C · waiting for answer');
    expect(SCHEDULE_TEXTS.en.requestsChip(0, 1)).toBe('Requests: 0 waiting · 1 in progress');
  });
});

describe('the week list and the menu', () => {
  it('names a week short enough not to be cut off', () => {
    expect(shortRange('2026-10-26', '2026-11-01', 'en')).toBe('26 Oct–1 Nov');
    expect(shortRange('2026-10-26', '2026-11-01', 'lt')).toBe('10-26–11-01');
    const label = SCHEDULE_TEXTS.en.weekOption(44, shortRange('2026-10-26', '2026-11-01', 'en'), 'sent', true);
    expect(label).toBe('W44 · 26 Oct–1 Nov · now · sent');
    expect(label.length).toBeLessThanOrEqual(32);
  });

  it('has five items for a manager, with Patterns inside Staff and Sent messages inside Inbox', () => {
    const t = SCHEDULE_TEXTS.en;
    const m = menuFor('manager', t);
    expect(m.map((x) => x.label)).toEqual(['Schedule', 'Staff', 'Month end', 'Inbox', 'Rules']);
    expect(menuFor('gm', t)[0].label).toBe('All branches');
    expect(m.filter((x) => isCurrent(x.pages, '/patterns')).map((x) => x.label)).toEqual(['Staff']);
    expect(m.filter((x) => isCurrent(x.pages, '/sent')).map((x) => x.label)).toEqual(['Inbox']);
    expect(m.filter((x) => isCurrent(x.pages, '/schedule/print')).map((x) => x.label)).toEqual(['Schedule']);
    expect(m.some((x) => x.label === 'Password')).toBe(false);   // it is in the menu under the person's name
  });
});

describe('LT / EN and Compact / Detailed', () => {
  it('has every English text in Lithuanian too', () => {
    expect(Object.keys(SCHEDULE_TEXTS.lt).sort()).toEqual(Object.keys(SCHEDULE_TEXTS.en).sort());
    expect(SCHEDULE_TEXTS.lt.clockSteps).toHaveLength(SCHEDULE_TEXTS.en.clockSteps.length);
    expect(SCHEDULE_TEXTS.lt.legend).toHaveLength(SCHEDULE_TEXTS.en.legend.length);
    expect(menuFor('manager', SCHEDULE_TEXTS.lt).map((x) => x.label)).toEqual(['Grafikas', 'Darbuotojai', 'Mėnesio pabaiga', 'Pranešimai', 'Taisyklės']);
  });

  it('remembers Compact or Detailed with the login, for that person only', async () => {
    await scene('roberta@demo.shiftlex.lt', async (q) => {
      const mine = () => q<{ c: boolean }>('select schedule_compact as c from profiles where user_id = app_user()');
      expect((await mine())[0].c).toBe(false);   // Detailed until chosen
      await q('select set_my_schedule_view(true)');
      expect((await mine())[0].c).toBe(true);
      const [{ n }] = await q<{ n: number }>('select count(*)::int as n from profiles where schedule_compact');
      expect(n).toBe(1);   // nobody else changed
    });
  });
});
