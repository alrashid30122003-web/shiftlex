// The manager's Staff & stations page (25 Nov 2026): the summary line, the filters and search, the grouping by station
// in pairs, the login and document states of each line, LT / EN, and the demo data (made-up companies and only
// @demo.shiftlex.lt addresses). Database scenes run as the real demo users on Wed 28 Oct 2026 and are undone at the end.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { itemFor, type Item } from './papers';
import { expiringThisMonth, groupRows, loginKind, matches, summary, type Row } from './staff';
import { STAFF_TEXTS, ltCount } from './staff-texts';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { DEMO_START } = await import('./clock');
const { loadPapers } = await import('./papers');
const { branchChecklists } = await import('./staff');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

async function scene(email: string, work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => {
    const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
    const [{ id }] = await q('select user_for_session($1) as id', [token]);
    await q("select set_config('app.user_id', $1, true)", [id]);
    await q('update settings set demo_now = $1::timestamptz, demo_saved = null', [DEMO_START]);
    await work(q);
    throw new Error('undo');
  })).rejects.toThrow('undo');
}

const today = '2026-10-31';
const valid = (kind: Item['kind']) => itemFor(kind, 'manager', { date: '2027-06-30' }, today);
const row = (x: Partial<Row>): Row => ({
  id: x.code ?? 'x', code: 'B-001', full_name: 'Test', station_id: 'grill', station: 'Grill', zone: 'B-GR', phone: null, citizenship: 'EU',
  pattern_id: 'p', pattern: 'Long / short week', pattern_week: 1, seq: 1, login: 'demo', items: [valid('contract'), valid('hygiene')], permit: null,
  parity: 'odd', longNow: false, ...x,
});

describe('one line per person', () => {
  it('says the login state in three words: active, not logged in yet, demo', () => {
    expect(loginKind('active')).toBe('active');
    expect(loginKind('new')).toBe('waiting');        // invited, one-time password still good
    expect(loginKind('expired')).toBe('waiting');    // invited, one-time password too old
    expect(loginKind('demo')).toBe('demo');
    expect(loginKind('off')).toBe('off');
    expect(loginKind(undefined)).toBe('none');
  });

  it('counts only what runs out from today to the end of this month as "expiring this month"', () => {
    const items = [itemFor('hygiene', 'worker', { date: '2026-10-31' }, today), itemFor('first_aid', 'worker', { date: '2026-11-01' }, today)];
    expect(expiringThisMonth(items, today).map((i) => i.kind)).toEqual(['hygiene']);
    expect(expiringThisMonth([itemFor('hygiene', 'worker', { date: '2026-02-28' }, '2026-02-10')], '2026-02-10')).toHaveLength(1);
  });

  it('adds up the summary line: active · not logged in yet · expiring this month · missing', () => {
    const rows = [
      row({ code: 'B-001', login: 'active' }),
      row({ code: 'B-002', login: 'waiting', items: [itemFor('hygiene', 'worker', { date: null }, today), itemFor('first_aid', 'worker', { date: '2026-10-31' }, today)] }),
      row({ code: 'B-003', login: 'none', items: [itemFor('permit', 'worker', { date: '2026-09-01' }, today)] }),   // ran out: counted as missing
    ];
    expect(summary(rows, today)).toEqual({ active: 3, notLoggedIn: 2, expiring: 1, missing: 2 });
  });

  it('filters by the chips and finds people by name, code, phone or station', () => {
    const a = row({ code: 'B-004', full_name: 'Marta Kazlauskienė', phone: '+370 612 34567', login: 'waiting' });
    const b = row({ code: 'B-005', full_name: 'Ali Rahman', citizenship: 'NONEU', permit: '2027-01-15', station: 'Bar', zone: 'B-BA' });
    expect([a, b].filter((r) => matches(r, 'nologin', '', today)).map((r) => r.code)).toEqual(['B-004']);
    expect([a, b].filter((r) => matches(r, 'noneu', '', today)).map((r) => r.code)).toEqual(['B-005']);
    expect([a, b].filter((r) => matches(r, 'all', 'marta', today)).map((r) => r.code)).toEqual(['B-004']);
    expect([a, b].filter((r) => matches(r, 'all', 'b-005', today)).map((r) => r.code)).toEqual(['B-005']);
    expect([a, b].filter((r) => matches(r, 'all', '61234567', today)).map((r) => r.code)).toEqual(['B-004']);   // spaces in the number do not matter
    expect([a, b].filter((r) => matches(r, 'all', 'bar', today)).map((r) => r.code)).toEqual(['B-005']);
    expect([a, b].filter((r) => matches(r, 'docs', '', today))).toHaveLength(0);   // everything valid
  });

  it('groups by station in pairs: the long week now first, then the partner, then extras; reserves last', () => {
    const stations = [{ id: 'grill', name: 'Grill', code: 'GR' }, { id: 'bar', name: 'Bar', code: 'BA' }];
    const rows = [
      row({ code: 'B-009', seq: 9, station_id: null, station: null }),                                   // reserve
      row({ code: 'B-001', seq: 1, parity: 'odd', longNow: false }),
      row({ code: 'B-002', seq: 2, parity: 'even', longNow: true, pattern_week: 2 }),
      row({ code: 'B-003', seq: 3, pattern_id: null, pattern: null, parity: null, longNow: null }),        // no pattern: an extra
      row({ code: 'B-004', seq: 4, station_id: 'bar' }),
    ];
    const groups = groupRows(stations, 'B', rows);
    expect(groups.map((g) => g.station?.zone ?? 'reserve')).toEqual(['B-GR', 'B-BA', 'reserve']);
    expect(groups[0].rows.map((r) => r.code)).toEqual(['B-002', 'B-001', 'B-003']);
    expect(groups[2].rows.map((r) => r.code)).toEqual(['B-009']);
  });
});

describe('LT / EN', () => {
  it('has every English text in Lithuanian too', () => {
    expect(Object.keys(STAFF_TEXTS.lt).sort()).toEqual(Object.keys(STAFF_TEXTS.en).sort());
    for (const k of ['chip', 'login', 'tabs', 'loginState'] as const) expect(Object.keys(STAFF_TEXTS.lt[k]).sort()).toEqual(Object.keys(STAFF_TEXTS.en[k]).sort());
  });

  it('uses the right Lithuanian number word', () => {
    const w = (n: number) => ltCount(n, 'aktyvus', 'aktyvūs', 'aktyvių');
    expect([1, 2, 9, 10, 11, 12, 19, 20, 21, 22, 30, 101, 111].map(w)).toEqual(
      ['aktyvus', 'aktyvūs', 'aktyvūs', 'aktyvių', 'aktyvių', 'aktyvių', 'aktyvių', 'aktyvių', 'aktyvus', 'aktyvūs', 'aktyvių', 'aktyvus', 'aktyvių']);
    expect(STAFF_TEXTS.lt.active(18)).toBe('18 aktyvių');
    expect(STAFF_TEXTS.en.longWeek('odd')).toBe('Long week (odd weeks)');
  });

  it('a manager can choose the language of the page, saved with the login', async () => {
    await scene('roberta@demo.shiftlex.lt', async (q) => {
      await q("select set_my_lang('lt')");
      const [{ lang }] = await q("select lang from profiles where user_id = current_setting('app.user_id')::uuid");
      expect(lang).toBe('lt');
    });
  });
});

describe('the list and the papers page say the same', () => {
  it('everyone’s checklist at once equals each person’s own papers page', async () => {
    await scene('roberta@demo.shiftlex.lt', async (q) => {
      const ws = await q<{ id: string }>("select id from v_workers where branch = 'B' and status <> 'archived' order by seq");
      expect(ws.length).toBeGreaterThan(10);
      // give one person a paper that runs out soon, so not every line is the same
      await q("select add_worker_file($1, 'hygiene', 'h.jpg', 'image/jpeg', $2, '2026-11-20')", [ws[0].id, Buffer.from([0xff, 0xd8, 0xff, 0xe0])]);
      const all = await branchChecklists(q, ws.map((w) => w.id), '2026-10-28');
      for (const w of ws) expect(all.get(w.id)).toEqual((await loadPapers(q, w.id, '2026-10-28'))!.items);
    });
  });
});

describe('demo data', () => {
  it('uses made-up company names', async () => {
    await scene('lina@demo.shiftlex.lt', async (q) => {   // the general manager sees the companies of the demo group
      const names = await q<{ name: string }>('select name from companies order by 1');
      expect(names.map((c) => c.name)).toEqual(['UAB Demo Kitchen A', 'UAB Demo Kitchen B', 'UAB Demo Kitchen C']);
    });
  });

  it('writes only @demo.shiftlex.lt (or the system’s own @shiftlex.local) addresses into the database', () => {
    const dir = 'netlify/database/migrations';
    const found = readdirSync(dir).flatMap((m) => readFileSync(`${dir}/${m}/migration.sql`, 'utf8').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/g) ?? []);
    expect(found.length).toBeGreaterThan(10);
    // the only others are the examples inside two error messages ("an address like name@restaurant.lt")
    expect(found.filter((a) => !/@(demo\.shiftlex\.lt|shiftlex\.local)$/.test(a)).sort()).toEqual(['name@gmail.com', 'name@restaurant.lt']);
  });
});
