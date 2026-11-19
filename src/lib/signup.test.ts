// Sign-up, and the wall between restaurant groups. Tested against the real local database, as the real people.
// Every test runs inside one transaction that is undone at the end: no account and no restaurant is left behind.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { SYSTEM_USER, rankCandidates } = await import('./cover');
const { DEMO_START } = await import('./clock');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });   // counting every table as three people takes longer the more weeks a restaurant has planned

// the person the database thinks is asking (the website sets this at the start of every request)
const who = (q: Q, id: string | null) => q("select set_config('app.user_id', $1, true)", [id ?? '']);
async function as(q: Q, email: string, password = 'demo-demo') {
  await who(q, null);
  const [{ token }] = await q('select login($1, $2) as token', [email, password]);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await who(q, id);
  return id as string;
}
// Something that must be refused: tried behind a savepoint, so the transaction can go on afterwards. Returns the error (or null).
async function refused(q: Q, sql: string, params: unknown[] = []) {
  await q('savepoint attempt');
  let error: { code?: string; message: string } | null = null;
  try { await q(sql, params); } catch (e) { error = e as { code?: string; message: string }; }
  await q('rollback to savepoint attempt');
  return error;
}
async function undone(work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => { await work(q); throw new Error('undo'); })).rejects.toThrow('undo');
}
const count = async (q: Q, from: string) => (await q<{ n: number }>(`select count(*)::int as n from ${from}`))[0].n;

// the owner of a new restaurant (an address that cannot exist: .example)
const OWNER = { restaurant: 'Kavinė Testas', company: 'UAB Testas', name: 'Ona Testė', email: 'owner@signup-test.example', password: 'four small green apples' };
async function signUp(q: Q, o: Partial<typeof OWNER> = {}) {
  const x = { ...OWNER, ...o };
  await who(q, null);
  const [{ token }] = await q('select sign_up($1, $2, $3, $4, $5) as token', [x.restaurant, x.company, x.name, x.email, x.password]);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await who(q, id);
  return id as string;
}
// the new restaurant gets a grill with two cooks who each have one shift
async function staffTheNewRestaurant(q: Q, day = '2026-12-01') {
  const [branch] = await q('select id from branches');
  const [station] = await q("insert into stations (branch_id, code, name, sort) values ($1, 'GR', 'Grill', 1) returning id", [branch.id]);
  const [petras] = await q("insert into workers (branch_id, full_name, station_id) values ($1, 'Petras Naujas', $2) returning id", [branch.id, station.id]);
  const [marija] = await q("insert into workers (branch_id, full_name, station_id) values ($1, 'Marija Nauja', $2) returning id", [branch.id, station.id]);
  const [shift] = await q('insert into shifts (station_id, worker_id, day) values ($1, $2, $3) returning id', [station.id, petras.id, day]);
  return { branch: branch.id as string, station: station.id as string, petras: petras.id as string, marija: marija.id as string, shift: shift.id as string };
}

describe('signing up a new restaurant', () => {
  it('makes a group, its company, restaurant A and the owner as general manager', async () => {
    await undone(async (q) => {
      await signUp(q);
      const [p] = await q('select role, full_name, branch_id from profiles where user_id = app_user()');
      expect(p).toEqual({ role: 'gm', full_name: 'Ona Testė', branch_id: null });
      expect(await q('select name, is_demo from groups')).toEqual([{ name: 'Kavinė Testas', is_demo: false }]);
      expect(await q('select name, code from companies')).toEqual([{ name: 'UAB Testas', code: null }]);
      expect(await q('select letter, name from branches')).toEqual([{ letter: 'A', name: 'Kavinė Testas' }]);   // "A" again, although the demo group has an A
      expect(await q("select action from audit_log")).toEqual([{ action: 'signup' }]);
    });
  });
  it('the owner can log in afterwards, also when the e-mail is typed in capital letters, and not with a wrong password', async () => {
    await undone(async (q) => {
      await signUp(q);
      await who(q, null);
      expect((await q('select login($1, $2) as t', [OWNER.email, OWNER.password]))[0].t).toBeTruthy();
      expect((await q('select login($1, $2) as t', [OWNER.email.toUpperCase(), OWNER.password]))[0].t).toBeTruthy();
      expect((await q('select login($1, $2) as t', [OWNER.email, 'four small green pears']))[0].t).toBeNull();
    });
  });
  it('a company name is not needed: the restaurant name is used', async () => {
    await undone(async (q) => {
      await signUp(q, { company: '  ' });
      expect(await q('select name from companies')).toEqual([{ name: 'Kavinė Testas' }]);
    });
  });
  it('explains in a plain sentence what was typed wrong, and makes nothing', async () => {
    await undone(async (q) => {
      const before = await (async () => { await as(q, 'lina@demo.shiftlex.lt'); await who(q, SYSTEM_USER); return count(q, 'branches'); })();
      await who(q, null);
      const tries: [Partial<typeof OWNER>, RegExp][] = [
        [{ restaurant: ' ' }, /name of your restaurant/],
        [{ name: 'O' }, /type your name/],
        [{ email: 'not-an-address' }, /real e-mail address/],
        [{ email: 'two words@test.example' }, /real e-mail address/],
        [{ password: 'too short' }, /at least 10 characters/],
        [{ password: OWNER.email.toUpperCase() }, /must not be your e-mail address/],
        [{ email: 'ROBERTA@demo.shiftlex.lt' }, /already has an account/],
        [{ company: 'x'.repeat(121) }, /company name is too long/],
      ];
      for (const [change, message] of tries) {
        const x = { ...OWNER, ...change };
        const error = await refused(q, 'select sign_up($1, $2, $3, $4, $5)', [x.restaurant, x.company, x.name, x.email, x.password]);
        expect(error?.code, JSON.stringify(change)).toBe('SL001');
        expect(error?.message).toMatch(message);
      }
      await who(q, SYSTEM_USER);
      expect(await count(q, 'branches')).toBe(before);   // no restaurant was made by any of the refused tries
    });
  });
  it('counts the tries: the sixth in an hour from the same connection is stopped, another connection is not', async () => {
    await undone(async (q) => {
      const tried = [];
      for (let i = 0; i < 6; i++) tried.push((await q('select signup_attempt($1) as ok', ['fingerprint-of-one-connection']))[0].ok);
      expect(tried).toEqual([true, true, true, true, true, false]);
      expect((await q('select signup_attempt($1) as ok', ['fingerprint-of-another-connection']))[0].ok).toBe(true);
    });
  });
  it('the website cannot read the list of tries', async () => {
    await expect(asUser(null, (q) => q('select * from signup_attempts'))).rejects.toThrow(/permission denied/);
  });
});

describe('the wall between restaurant groups', () => {
  const PRIVATE = ['workers', 'shifts', 'schedule_weeks', 'covers', 'offers', 'cover_events', 'notifications', 'deadlines', 'documents',
    'month_closes', 'corrections', 'busy_days', 'leave_requests', 'stations', 'v_workers', 'v_shifts', 'patterns where branch_id is not null'];

  it('a new owner sees nothing of the demonstration group', async () => {
    await undone(async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      for (const t of ['workers', 'shifts', 'schedule_weeks', 'stations', 'patterns where branch_id is not null']) expect(await count(q, t), `the demo group has ${t}`).toBeGreaterThan(0);
      await signUp(q);
      for (const t of PRIVATE) expect(await count(q, t), t).toBe(0);
      expect(await count(q, 'profiles')).toBe(1);                              // only their own
      expect(await count(q, 'groups')).toBe(1);
      expect(await count(q, 'patterns where branch_id is null')).toBeGreaterThan(0);   // the examples to copy are for everyone
    });
  });

  it('nobody in the demonstration group sees the new restaurant, its station, its workers or its shifts', async () => {
    await undone(async (q) => {
      const seen = async () => {
        const n: Record<string, number> = {};
        // (log-ins are left out of the log count: other test files log in as demo people at the same moment)
        for (const t of ['groups', 'companies', 'branches', 'stations', 'workers', 'shifts', 'profiles', "audit_log where action <> 'login'"]) n[t] = await count(q, t);
        return n;
      };
      const lina = await as(q, 'lina@demo.shiftlex.lt'), roberta = await as(q, 'roberta@demo.shiftlex.lt'), egle = await as(q, 'egle@demo.shiftlex.lt');
      await who(q, lina); const linaBefore = await seen();
      await who(q, roberta); const astaBefore = await seen();
      await who(q, egle); const egleBefore = await seen();

      await signUp(q);
      await staffTheNewRestaurant(q);
      expect(await count(q, 'workers')).toBe(2);                               // the owner sees their own two cooks

      await who(q, lina); expect(await seen()).toEqual(linaBefore);
      await who(q, roberta); expect(await seen()).toEqual(astaBefore);
      await who(q, egle); expect(await seen()).toEqual(egleBefore);
      await who(q, lina);
      expect(await count(q, "v_workers where full_name in ('Petras Naujas', 'Marija Nauja')")).toBe(0);
      expect(await count(q, "branches where name = 'Kavinė Testas'")).toBe(0);
    });
  });

  it('nobody can write into another group: adding is refused, changing touches nothing', async () => {
    await undone(async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      const [demoB] = await q("select id from branches where letter = 'B'");
      const [demoGrill] = await q("select id from stations where branch_id = $1 and code = 'GR'", [demoB.id]);
      const [jonas] = await q("select id from v_workers where code = 'B-001'");
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');

      const owner = await signUp(q);
      const mine = await staffTheNewRestaurant(q);
      // the new owner → the demonstration group
      expect((await refused(q, "insert into workers (branch_id, full_name) values ($1, 'X')", [demoB.id]))?.message).toMatch(/row-level security/);
      expect((await refused(q, "insert into stations (branch_id, code, name) values ($1, 'ZZ', 'X')", [demoB.id]))?.message).toMatch(/row-level security/);
      expect((await refused(q, 'insert into shifts (station_id, worker_id, day) values ($1, $2, $3)', [demoGrill.id, mine.petras, '2026-12-02']))?.message).toMatch(/row-level security|only by accepting an offer/);
      // … and they cannot pull a cook of the demonstration group onto their own grill, nor send that cook an offer
      expect((await refused(q, 'insert into shifts (station_id, worker_id, day) values ($1, $2, $3)', [mine.station, jonas.id, '2026-12-02']))?.message).toMatch(/only by accepting an offer/);
      expect((await refused(q, 'update shifts set worker_id = $1 where id = $2', [jonas.id, mine.shift]))?.message).toMatch(/only by accepting an offer/);
      const [{ id: open }] = await q('select report_sick($1) as id', [mine.shift]);
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      expect((await refused(q, `insert into offers (cover_id, worker_id, tier, status, day, start_time, end_time, zone, rate, created_at)
                                values ($1, $2, 3, 'pending', '2026-12-01', '10:00', '22:00', 'A-GR', 2, now())`, [cover.id, jonas.id]))?.message).toMatch(/row-level security/);
      expect(await q("update workers set phone = '+37060000000' where id = $1 returning id", [jonas.id])).toHaveLength(0);
      expect(await q("update shifts set note = 'x' where worker_id = $1 returning id", [jonas.id])).toHaveLength(0);
      expect(await q("update branches set closed_on_holidays = true where id = $1 returning id", [demoB.id])).toHaveLength(0);
      expect((await refused(q, "select report_sick((select id from shifts where worker_id = $1 and kind = 'planned' order by day desc limit 1))", [jonas.id]))).not.toBeNull();
      // the demonstration group → the new restaurant: the manager and even the general manager
      for (const person of [roberta, await as(q, 'lina@demo.shiftlex.lt')]) {
        await who(q, person);
        expect((await refused(q, "insert into workers (branch_id, full_name) values ($1, 'X')", [mine.branch]))?.message).toMatch(/row-level security/);
        expect(await q("update workers set phone = '+37060000000' where id = $1 returning id", [mine.petras])).toHaveLength(0);
        expect((await refused(q, 'select report_sick($1)', [mine.shift]))?.message).toMatch(/cannot be reported sick|Not allowed/);
      }
      await who(q, owner);
      expect(await q("update workers set phone = '+37060000000' where id = $1 returning id", [mine.petras])).toHaveLength(1);   // in their own restaurant it works
    });
  });

  it('a shift can be reported sick only by the worker or by a manager of that branch (a hole these tests found)', async () => {
    await undone(async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      await q('update settings set demo_now = $1::timestamptz, demo_saved = null', [DEMO_START]);
      const [shift] = await q("select id from v_shifts where worker_code = 'B-001' and day = '2026-10-29'");   // Jonas, branch B, Thursday
      const noBody = async () => { await who(q, null); return refused(q, 'select report_sick($1)', [shift.id]); };
      expect((await noBody())?.message).toMatch(/Not allowed/);                               // nobody logged in
      await as(q, 'povilas@demo.shiftlex.lt');                                                   // the manager of branch C, same group
      expect((await refused(q, 'select report_sick($1)', [shift.id]))?.message).toMatch(/Not allowed/);
      await as(q, 'egle@demo.shiftlex.lt');                                                    // another worker of branch B
      expect((await refused(q, 'select report_sick($1)', [shift.id]))?.message).toMatch(/Not allowed/);
      await signUp(q);                                                                         // the owner of another group
      expect((await refused(q, 'select report_sick($1)', [shift.id]))?.message).toMatch(/Not allowed/);
      await as(q, 'roberta@demo.shiftlex.lt');                                                    // Jonas's own manager may
      expect(await q('select report_sick($1) as id', [shift.id])).toHaveLength(1);
    });
  });

  it('a manager cannot put a worker of another branch on their own station: lending goes through an offer (a hole these tests found)', async () => {
    await undone(async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      const [ruta] = await q("select id from v_workers where code = 'A-002'");                 // grill, branch A, same group
      const [grillB] = await q("select st.id from stations st join branches b on b.id = st.branch_id where b.letter = 'B' and st.code = 'GR'");
      const [own] = await q("select id from v_workers where code = 'B-002'");
      await as(q, 'roberta@demo.shiftlex.lt');
      expect((await refused(q, 'insert into shifts (station_id, worker_id, day) values ($1, $2, $3)', [grillB.id, ruta.id, '2026-12-05']))?.message).toMatch(/only by accepting an offer/);
      expect(await q('insert into shifts (station_id, worker_id, day) values ($1, $2, $3) returning id', [grillB.id, own.id, '2026-12-05'])).toHaveLength(1);
    });
  });

  it('a replacement is never looked for in another group, and nobody learns another group’s shift times', async () => {
    await undone(async (q) => {
      const lina = await as(q, 'lina@demo.shiftlex.lt');
      await q('update settings set demo_now = $1::timestamptz, demo_saved = null', [DEMO_START]);   // the demo story's day, Wed 28 Oct 2026
      const owner = await signUp(q);
      const mine = await staffTheNewRestaurant(q, '2026-10-29');                // the new restaurant has a grill too, and Petras works that Thursday
      // Jonas (demo branch B, grill) reports sick for Thursday 29 Oct
      await as(q, 'b-001@demo.shiftlex.lt');
      const [{ id: open }] = await q("select report_sick((select id from v_shifts where worker_code = 'B-001' and day = '2026-10-29')) as id");
      await as(q, 'roberta@demo.shiftlex.lt');
      const others = await q('select full_name, branch from other_branch_candidates($1)', [open]);
      expect(others.length).toBeGreaterThan(0);
      expect(others.every((w) => ['A', 'C'].includes(w.branch))).toBe(true);
      expect(others.map((w) => w.full_name)).not.toContain('Petras Naujas');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      expect((await rankCandidates(q, cover.id)).map((c) => c.full_name)).not.toContain('Petras Naujas');
      // shift times: Roberta and Lina get nothing about Petras; his own general manager does
      const times = (w: string) => q('select day from candidate_shifts($1::uuid[], $2, $3)', [[w], '2026-10-22', '2026-11-05']);
      expect(await times(mine.petras)).toHaveLength(0);
      await who(q, lina); expect(await times(mine.petras)).toHaveLength(0);
      await who(q, owner); expect(await times(mine.petras)).toHaveLength(1);
    });
  });

  it('the general managers who are told about a branch are those of its own group', async () => {
    await undone(async (q) => {
      const lina = await as(q, 'lina@demo.shiftlex.lt');
      const [demoB] = await q("select id from branches where letter = 'B'");
      const owner = await signUp(q);
      const [mine] = await q('select id from branches');
      const told = async (branch: string) => (await q('select gm_users($1) as id', [branch])).map((r) => r.id);
      expect(await told(demoB.id)).toEqual([lina]);
      expect(await told(mine.id)).toEqual([owner]);
    });
  });

  it('only the demonstration group can move the demo clock', async () => {
    await undone(async (q) => {
      await signUp(q);
      expect(await q('update settings set demo_now = now() returning id')).toHaveLength(0);
      expect((await q('select in_demo_group() as demo'))[0].demo).toBe(false);
      await as(q, 'roberta@demo.shiftlex.lt');
      expect(await q('update settings set demo_saved = demo_saved returning id')).toHaveLength(1);
    });
  });

  it('the system’s own job still reaches every group', async () => {
    await undone(async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      const demo = await count(q, 'branches');
      await signUp(q);
      const mine = await staffTheNewRestaurant(q);
      await who(q, SYSTEM_USER);
      expect(await count(q, 'branches')).toBe(demo + 1);
      expect((await q('select manages($1) as ok', [mine.branch]))[0].ok).toBe(true);
      expect(await count(q, "v_workers where full_name = 'Petras Naujas'")).toBe(1);
    });
  });
});

describe('a group grows: the general manager adds a restaurant', () => {
  it('gives the next letters, in the same company or a new one, and only to a general manager', async () => {
    await undone(async (q) => {
      const lina = await as(q, 'lina@demo.shiftlex.lt');
      const demoBranches = await count(q, 'branches');
      await signUp(q);
      expect((await q("select add_branch('Antra kavinė', '') as l"))[0].l).toBe('B');
      expect((await q("select add_branch('Trečia kavinė', 'UAB Kita') as l"))[0].l).toBe('C');
      expect(await q('select b.letter, b.name, c.name as company from branches b join companies c on c.id = b.company_id order by b.letter')).toEqual([
        { letter: 'A', name: 'Kavinė Testas', company: 'UAB Testas' },
        { letter: 'B', name: 'Antra kavinė', company: 'UAB Testas' },
        { letter: 'C', name: 'Trečia kavinė', company: 'UAB Kita' },
      ]);
      expect((await refused(q, "select add_branch('X', '')"))?.code).toBe('SL001');           // a name of one letter
      await who(q, lina);
      expect(await count(q, 'branches')).toBe(demoBranches);                                  // Lina's group did not grow
      await as(q, 'roberta@demo.shiftlex.lt');
      const error = await refused(q, "select add_branch('Ne mano', '')");
      expect(error?.code).toBe('SL001');
      expect(error?.message).toMatch(/Only the general manager/);
    });
  });
});

describe('one restaurant on its own', () => {
  it('a cook is reported sick: the only candidate is the other cook, and no other branch is asked', async () => {
    await undone(async (q) => {
      await signUp(q);
      const mine = await staffTheNewRestaurant(q);
      const [{ id: open }] = await q('select report_sick($1) as id', [mine.shift]);   // the owner reports for Petras
      expect(await q('select * from other_branch_candidates($1)', [open])).toHaveLength(0);
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const ranked = await rankCandidates(q, cover.id);
      expect(ranked.map((c) => [c.full_name, c.tier])).toEqual([['Marija Nauja', 1]]);
      expect(await count(q, "deadlines where kind = 'NP-SD2'")).toBe(1);        // the Sodra deadline is made for a single restaurant too
    });
  });
});
