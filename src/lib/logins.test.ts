// Logins for the people a manager adds, one-time passwords and changing one's own password.
// Tested against the real local database, as the real people. Every test runs inside one transaction that is undone
// at the end: no login is left behind.
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { describe, expect, it, vi } from 'vitest';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 60_000 });   // a real password is hashed slowly on purpose (about a quarter of a second each time)

const who = (q: Q, id: string | null) => q("select set_config('app.user_id', $1, true)", [id ?? '']);
// log in: the session token and the user it belongs to (null when the password was not accepted)
async function logIn(q: Q, email: string, password: string) {
  await who(q, null);
  const [{ token }] = await q<{ token: string | null }>('select login($1, $2) as token', [email, password]);
  if (!token) return null;
  const [{ id }] = await q<{ id: string }>('select user_for_session($1) as id', [token]);
  await who(q, id);
  return { token, id };
}
const as = (q: Q, email: string) => logIn(q, email, 'demo-demo');
const alive = async (q: Q, token: string) => (await q<{ id: string | null }>('select user_for_session($1) as id', [token]))[0].id !== null;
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
// Two tests must move a date into the past, which the website's own database login cannot do. They run on a second
// connection as the owner of the database (PG_ADMIN_URL), which acts as the website's role except inside owner(…).
// Everything is undone at the end, like in the other tests.
type Owner = (sql: string, params?: unknown[]) => Promise<unknown>;
async function undoneWithOwner(work: (q: Q, owner: Owner) => Promise<void>) {
  const url = new URL(process.env.PG_ADMIN_URL!);
  url.pathname = new URL(process.env.DATABASE_URL!).pathname;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query('begin');
    await client.query('set local role shiftlex_app');
    const q = (async (sql: string, params?: unknown[]) => (await client.query(sql, params)).rows) as Q;
    const owner: Owner = async (sql, params) => {
      await client.query('reset role');
      try { return (await client.query(sql, params)).rows; } finally { await client.query('set local role shiftlex_app'); }
    };
    await work(q, owner);
  } finally {
    await client.query('rollback');
    await client.end();
  }
}

type Card = { o_name: string; o_email: string; o_password: string; o_until: Date };
const MAIL = 'nauja@logins-test.example', OWN = 'seven quiet brown horses';
// Roberta (manager of B) adds a new cook and makes a login for her
async function newWorkerWithLogin(q: Q, email = MAIL) {
  await as(q, 'roberta@demo.shiftlex.lt');
  const [w] = await q<{ id: string }>("insert into workers (branch_id, full_name) values (my_branch(), 'Nauja Testė') returning id");
  const [card] = await q<Card>('select * from create_login($1, $2)', [w.id, email]);
  return { worker: w.id, card };
}
const stateOf = async (q: Q, email: string) =>
  (await q<{ state: string }>('select state from logins_of(my_branch()) where email = $1', [email]))[0]?.state;

describe('a manager makes a login for a worker', () => {
  it('gives a one-time password; the worker logs in with it and must choose an own password', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q, '  Nauja@Logins-Test.example ');
      expect(card.o_name).toBe('Nauja Testė');
      expect(card.o_email).toBe(MAIL);                                   // stored in small letters, without spaces
      expect(card.o_password).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
      const days = (new Date(card.o_until).getTime() - Date.now()) / 86400000;
      expect(days).toBeGreaterThan(6.9); expect(days).toBeLessThan(7.1);
      expect(await stateOf(q, MAIL)).toBe('new');

      const first = await logIn(q, MAIL, card.o_password);
      expect(first).not.toBeNull();
      expect(await q('select email, must_change, demo from my_login()')).toEqual([{ email: MAIL, must_change: true, demo: false }]);
      expect(await q('select role, full_name from profiles where user_id = app_user()')).toEqual([{ role: 'worker', full_name: 'Nauja Testė' }]);

      // the first own password: the one-time password is not asked again
      expect((await q('select change_password(null, $1, $2) as ok', [OWN, first!.token]))[0].ok).toBe(true);
      expect(await q('select must_change from my_login()')).toEqual([{ must_change: false }]);
      expect(await logIn(q, MAIL, card.o_password)).toBeNull();          // the one-time password is worth nothing now
      expect(await logIn(q, MAIL, OWN)).not.toBeNull();
      await as(q, 'roberta@demo.shiftlex.lt');
      expect(await stateOf(q, MAIL)).toBe('active');
    });
  });
  it('accepts the one-time password in small letters and with spaces around it', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q);
      expect(await logIn(q, MAIL, `  ${card.o_password.toLowerCase()} `)).not.toBeNull();
    });
  });
  it('the new worker sees only what a worker may see', async () => {
    await undone(async (q) => {
      const { worker, card } = await newWorkerWithLogin(q);
      await logIn(q, MAIL, card.o_password);
      expect(await q('select my_role() as role, my_worker() as worker')).toEqual([{ role: 'worker', worker }]);
      expect((await q('select id from workers')).map((w) => w.id)).toEqual([worker]);   // only herself
      expect(await q('select * from logins_of(my_branch())')).toEqual([]);              // and nobody's login
    });
  });
  it('explains what is wrong: a bad address, an address of the demonstration, an address or a worker that already has a login', async () => {
    await undone(async (q) => {
      const { worker } = await newWorkerWithLogin(q);
      const [other] = await q<{ id: string }>("insert into workers (branch_id, full_name) values (my_branch(), 'Kitas Testas') returning id");
      const tries: [string, string, RegExp][] = [
        [other.id, 'not-an-address', /real e-mail address/],
        [other.id, 'someone@demo.shiftlex.lt', /belong to the demonstration/],
        [other.id, MAIL.toUpperCase(), /already belongs to another login/],
        [other.id, 'roberta@demo.shiftlex.lt', /belong to the demonstration/],
        [worker, 'second@logins-test.example', /already has a login \(nauja@logins-test\.example\)/],
        ['00000000-0000-0000-0000-00000000abcd', 'x@logins-test.example', /Worker not found/],
      ];
      for (const [id, email, message] of tries) {
        const error = await refused(q, 'select * from create_login($1, $2)', [id, email]);
        expect(error?.code, email).toBe('SL001');
        expect(error?.message).toMatch(message);
      }
    });
  });
  it('a worker who has only a login of the demonstration gets an own one in its place', async () => {
    await undone(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const [egle] = await q<{ id: string }>("select id from v_workers where code = 'B-002'");
      expect((await q('select state from logins_of(my_branch()) where worker_id = $1', [egle.id]))[0].state).toBe('demo');
      const [card] = await q<Card>('select * from create_login($1, $2)', [egle.id, 'egle@logins-test.example']);
      expect(await as(q, 'egle@demo.shiftlex.lt')).toBeNull();           // the shared login is gone
      const own = await logIn(q, 'egle@logins-test.example', card.o_password);
      expect((await q('select my_worker() as w'))[0].w).toBe(egle.id);   // the same person, with her shifts and history
      expect(own).not.toBeNull();
    });
  });
  it('is refused for a worker who has left', async () => {
    await undone(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const [w] = await q<{ id: string }>("insert into workers (branch_id, full_name, status, last_day) values (my_branch(), 'Buvusi Testė', 'archived', app_today()) returning id");
      const error = await refused(q, 'select * from create_login($1, $2)', [w.id, MAIL]);
      expect(error?.code).toBe('SL001');
      expect(error?.message).toMatch(/has left/);
    });
  });
});

describe('who may look after a login', () => {
  it('not a worker, not the manager of another restaurant, not another restaurant group', async () => {
    await undone(async (q) => {
      const { worker, card } = await newWorkerWithLogin(q);
      const [{ b: branchB }] = await q<{ b: string }>('select my_branch() as b');
      const user = (await logIn(q, MAIL, card.o_password))!.id;
      const cannot = async (email: string, password = 'demo-demo') => {
        await logIn(q, email, password);
        expect((await refused(q, 'select * from create_login($1, $2)', [worker, 'x@logins-test.example']))?.message, email).toMatch(/Worker not found|already has a login/);
        expect((await refused(q, 'select * from reset_login($1)', [user]))?.message, email).toBe('Login not found.');
        expect((await refused(q, 'select set_login_active($1, false)', [user]))?.message, email).toBe('Login not found.');
        expect(await q('select * from logins_of($1)', [branchB])).toEqual([]);
      };
      await cannot('b-001@demo.shiftlex.lt');          // a worker of the same restaurant
      await cannot('povilas@demo.shiftlex.lt');          // the manager of restaurant C
      await who(q, null);
      await q("select sign_up('Kavinė Testas', '', 'Ona Testė', 'owner@logins-test.example', 'four small green apples')");
      await cannot('owner@logins-test.example', 'four small green apples');   // the general manager of another group
      // Nauja herself cannot give herself a new one-time password or switch herself on and off
      await logIn(q, MAIL, card.o_password);
      expect((await refused(q, 'select * from reset_login($1)', [user]))?.message).toBe('Login not found.');
      // … and after all that her login is untouched
      expect(await logIn(q, MAIL, card.o_password)).not.toBeNull();
    });
  });
  it('the general manager of the group may, the manager of the restaurant may; nobody may touch a manager or a general manager except the general manager', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q);
      const user = (await logIn(q, MAIL, card.o_password))!.id;
      const roberta = (await as(q, 'roberta@demo.shiftlex.lt'))!.id, lina = (await as(q, 'lina@demo.shiftlex.lt'))!.id;
      // Lina (general manager of the group) gives Nauja a new one-time password
      const [again] = await q<Card>('select * from reset_login($1)', [user]);
      expect(again.o_password).not.toBe(card.o_password);
      // a manager cannot reset another manager, the general manager, or herself
      const povilas = (await as(q, 'povilas@demo.shiftlex.lt'))!.id;
      for (const target of [roberta, lina, povilas]) {
        expect((await refused(q, 'select * from reset_login($1)', [target]))?.message).toBe('Login not found.');
        expect((await refused(q, 'select set_login_active($1, false)', [target]))?.message).toBe('Login not found.');
      }
      // the shared logins of the demonstration stay as they are, also for the general manager
      await as(q, 'lina@demo.shiftlex.lt');
      expect((await refused(q, 'select * from reset_login($1)', [roberta]))?.message).toMatch(/shared login of the demonstration/);
      expect((await refused(q, 'select set_login_active($1, false)', [roberta]))?.message).toMatch(/shared login of the demonstration/);
    });
  });
  it('only a general manager makes a manager, and only for a restaurant of the own group', async () => {
    await undone(async (q) => {
      const M = 'vadove@logins-test.example';
      await as(q, 'roberta@demo.shiftlex.lt');
      const [{ b: branchB }] = await q<{ b: string }>('select my_branch() as b');
      expect((await refused(q, 'select * from create_manager_login($1, $2, $3)', [branchB, 'Vadovė Testė', M]))?.message).toMatch(/Only the general manager/);
      // a new restaurant group: its owner cannot make a manager for a restaurant of the demonstration group …
      await who(q, null);
      await q("select sign_up('Kavinė Testas', '', 'Ona Testė', 'owner@logins-test.example', 'four small green apples')");
      await logIn(q, 'owner@logins-test.example', 'four small green apples');
      expect((await refused(q, 'select * from create_manager_login($1, $2, $3)', [branchB, 'Vadovė Testė', M]))?.message).toMatch(/Only the general manager/);
      // … but for the own restaurant, and that manager then manages exactly this restaurant
      const [mine] = await q<{ id: string }>('select id from branches');
      expect((await refused(q, 'select * from create_manager_login($1, $2, $3)', [mine.id, 'V', M]))?.message).toMatch(/manager's name/);
      const [card] = await q<Card>('select * from create_manager_login($1, $2, $3)', [mine.id, 'Vadovė Testė', M]);
      expect(await q('select role, full_name, state from logins_of($1)', [mine.id])).toEqual([{ role: 'manager', full_name: 'Vadovė Testė', state: 'new' }]);
      const session = await logIn(q, M, card.o_password);
      await q('select change_password(null, $1, $2)', [OWN, session!.token]);
      expect(await q('select my_role() as role, my_branch() as branch, manages($1) as own, manages($2) as other', [mine.id, branchB]))
        .toEqual([{ role: 'manager', branch: mine.id, own: true, other: false }]);
      expect(await q('select letter from branches')).toEqual([{ letter: 'A' }]);   // sees only the own group
      // the general manager of the demonstration group cannot touch this manager
      await as(q, 'lina@demo.shiftlex.lt');
      expect((await refused(q, 'select * from reset_login($1)', [session!.id]))?.message).toBe('Login not found.');
      expect(await q('select * from logins_of($1)', [mine.id])).toEqual([]);
    });
  });
});

describe('forgotten password, switching off, leaving', () => {
  it('a new one-time password: the old password stops working and the person is logged out everywhere', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q);
      const session = (await logIn(q, MAIL, card.o_password))!;
      await q('select change_password(null, $1, $2)', [OWN, session.token]);
      await as(q, 'roberta@demo.shiftlex.lt');
      const [again] = await q<Card>('select * from reset_login($1)', [session.id]);
      expect(await alive(q, session.token)).toBe(false);
      expect(await logIn(q, MAIL, OWN)).toBeNull();
      const back = await logIn(q, MAIL, again.o_password);
      expect(back).not.toBeNull();
      expect(await q('select must_change from my_login()')).toEqual([{ must_change: true }]);
    });
  });
  it('a login that is switched off: logged out at once, cannot log in, and works again when switched on', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q);
      const session = (await logIn(q, MAIL, card.o_password))!;
      await as(q, 'roberta@demo.shiftlex.lt');
      await q('select set_login_active($1, false)', [session.id]);
      expect(await stateOf(q, MAIL)).toBe('off');
      expect(await alive(q, session.token)).toBe(false);
      await who(q, null);
      const error = await refused(q, 'select login($1, $2)', [MAIL, card.o_password]);
      expect(error?.code).toBe('SL001');
      expect(error?.message).toMatch(/switched off/);
      expect(await logIn(q, MAIL, 'a wrong password')).toBeNull();      // with a wrong password nothing is told
      await as(q, 'roberta@demo.shiftlex.lt');
      await q('select set_login_active($1, true)', [session.id]);
      expect(await logIn(q, MAIL, card.o_password)).not.toBeNull();
    });
  });
  it('a worker who has left can log in until the last working day, and not after it', async () => {
    await undone(async (q) => {
      const { worker, card } = await newWorkerWithLogin(q);
      const session = (await logIn(q, MAIL, card.o_password))!;
      await as(q, 'roberta@demo.shiftlex.lt');
      await q("update workers set status = 'archived', last_day = app_today() where id = $1", [worker]);
      expect(await alive(q, session.token)).toBe(true);                  // today is still a working day
      await q('update workers set last_day = app_today() - 1 where id = $1', [worker]);
      expect(await alive(q, session.token)).toBe(false);
      await who(q, null);
      expect((await refused(q, 'select login($1, $2)', [MAIL, card.o_password]))?.message).toMatch(/switched off/);
      // the archive is undone: the login works again
      await as(q, 'roberta@demo.shiftlex.lt');
      await q("update workers set status = 'active', last_day = null where id = $1", [worker]);
      expect(await logIn(q, MAIL, card.o_password)).not.toBeNull();
    });
  });
  it('a one-time password that is older than seven days is refused', async () => {
    await undoneWithOwner(async (q, owner) => {
      const { card } = await newWorkerWithLogin(q);
      await owner("update users set temp_expires = now() - interval '1 minute' where email = $1", [MAIL]);
      expect(await stateOf(q, MAIL)).toBe('expired');
      await who(q, null);
      const error = await refused(q, 'select login($1, $2)', [MAIL, card.o_password]);
      expect(error?.code).toBe('SL001');
      expect(error?.message).toMatch(/too old/);
    });
  });
});

describe('a manager changes the e-mail address of a login', () => {
  const NEXT = 'nauja.kita@logins-test.example';
  it('the old address stops working, the person is logged out, and a new one-time password comes with the new address', async () => {
    await undone(async (q) => {
      const { worker, card } = await newWorkerWithLogin(q);
      const session = (await logIn(q, MAIL, card.o_password))!;
      await q('select change_password(null, $1, $2)', [OWN, session.token]);
      await as(q, 'roberta@demo.shiftlex.lt');
      const [again] = await q<Card>('select * from change_login_email($1, $2)', [session.id, `  ${NEXT.toUpperCase()} `]);
      expect(again.o_name).toBe('Nauja Testė');
      expect(again.o_email).toBe(NEXT);
      expect(again.o_password).not.toBe(card.o_password);
      expect(await q('select email, state from logins_of(my_branch()) where worker_id = $1', [worker])).toEqual([{ email: NEXT, state: 'new' }]);
      expect(await alive(q, session.token)).toBe(false);
      expect(await logIn(q, MAIL, OWN)).toBeNull();                      // the old address: nobody there any more
      expect(await logIn(q, NEXT, OWN)).toBeNull();                      // the old password does not move to the new address
      expect(await logIn(q, NEXT, again.o_password)).not.toBeNull();
      expect((await q('select my_worker() as w'))[0].w).toBe(worker);    // the same person, with her shifts and history
      expect(await q('select must_change from my_login()')).toEqual([{ must_change: true }]);
      // the old address is free: it can be given to somebody else
      await as(q, 'roberta@demo.shiftlex.lt');
      const [other] = await q<{ id: string }>("insert into workers (branch_id, full_name) values (my_branch(), 'Kitas Testas') returning id");
      expect((await q<Card>('select * from create_login($1, $2)', [other.id, MAIL]))[0].o_email).toBe(MAIL);
      // the general manager reads in the log that it happened and who did it, not the addresses
      const roberta = (await as(q, 'roberta@demo.shiftlex.lt'))!.id;
      await as(q, 'lina@demo.shiftlex.lt');
      expect(await q("select user_id, detail from audit_log where action = 'login.email'")).toEqual([{ user_id: roberta, detail: { for: session.id } }]);
    });
  });
  it('explains what is wrong: the same address, a bad one, one of the demonstration, one that belongs to somebody else', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q);
      const user = (await logIn(q, MAIL, card.o_password))!.id;
      await as(q, 'roberta@demo.shiftlex.lt');
      const [other] = await q<{ id: string }>("insert into workers (branch_id, full_name) values (my_branch(), 'Kitas Testas') returning id");
      await q('select * from create_login($1, $2)', [other.id, NEXT]);
      const tries: [string, RegExp][] = [
        [MAIL.toUpperCase(), /already the e-mail address of this login/],
        ['not-an-address', /real e-mail address/],
        ['someone@demo.shiftlex.lt', /belong to the demonstration/],
        [NEXT, /already belongs to another login/],
      ];
      for (const [email, message] of tries) {
        const error = await refused(q, 'select * from change_login_email($1, $2)', [user, email]);
        expect(error?.code, email).toBe('SL001');
        expect(error?.message).toMatch(message);
      }
      expect(await logIn(q, MAIL, card.o_password)).not.toBeNull();      // nothing changed
    });
  });
  it('only the people who look after the login may do it, and never for a login of the demonstration', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q);
      const user = (await logIn(q, MAIL, card.o_password))!.id;          // Nauja herself
      const notFound = async () => expect((await refused(q, 'select * from change_login_email($1, $2)', [user, NEXT]))?.message).toBe('Login not found.');
      await notFound();
      await as(q, 'b-001@demo.shiftlex.lt'); await notFound();           // a colleague
      await as(q, 'povilas@demo.shiftlex.lt'); await notFound();         // the manager of restaurant C
      await who(q, null);
      await q("select sign_up('Kavinė Testas', '', 'Ona Testė', 'owner@logins-test.example', 'four small green apples')");
      await logIn(q, 'owner@logins-test.example', 'four small green apples'); await notFound();   // another restaurant group
      await who(q, null); await notFound();                              // nobody logged in
      // the general manager of the group may; but not for the shared logins, and a manager not for another manager
      const roberta = (await as(q, 'roberta@demo.shiftlex.lt'))!.id;
      await as(q, 'povilas@demo.shiftlex.lt');
      expect((await refused(q, 'select * from change_login_email($1, $2)', [roberta, NEXT]))?.message).toBe('Login not found.');
      await as(q, 'lina@demo.shiftlex.lt');
      expect((await refused(q, 'select * from change_login_email($1, $2)', [roberta, NEXT]))?.message).toMatch(/shared login of the demonstration/);
      expect((await q<Card>('select * from change_login_email($1, $2)', [user, NEXT]))[0].o_email).toBe(NEXT);
      expect(await as(q, 'roberta@demo.shiftlex.lt')).not.toBeNull();
    });
  });
});

describe('guessing a password is slowed down', () => {
  it('after five wrong passwords for one address, 15 minutes of nothing: not even the right password', async () => {
    await undoneWithOwner(async (q, owner) => {
      const { card } = await newWorkerWithLogin(q);
      for (let i = 0; i < 5; i++) expect(await logIn(q, MAIL, `wrong guess ${i}`)).toBeNull();
      await who(q, null);
      const error = await refused(q, 'select login($1, $2)', [MAIL, card.o_password]);
      expect(error?.code).toBe('SL001');
      expect(error?.message).toMatch(/Too many wrong tries/);
      expect(await as(q, 'roberta@demo.shiftlex.lt')).not.toBeNull();       // other people are not held up
      // 15 minutes later the right password works again
      await owner("update login_failures set at = at - interval '16 minutes' where email = $1", [MAIL]);
      expect(await logIn(q, MAIL, card.o_password)).not.toBeNull();
    });
  });
  it('an address that has no login is treated the same way, so the answer does not tell which addresses exist', async () => {
    await undone(async (q) => {
      const NOBODY = 'nobody@logins-test.example';
      for (let i = 0; i < 5; i++) expect(await logIn(q, NOBODY, 'a wrong password')).toBeNull();
      await who(q, null);
      expect((await refused(q, 'select login($1, $2)', [NOBODY, 'a wrong password']))?.message).toMatch(/Too many wrong tries/);
    });
  });
  it('a right password clears the count', async () => {
    await undone(async (q) => {
      const { card } = await newWorkerWithLogin(q);
      for (let round = 0; round < 2; round++) {
        for (let i = 0; i < 4; i++) expect(await logIn(q, MAIL, 'a wrong password')).toBeNull();
        expect(await logIn(q, MAIL, card.o_password)).not.toBeNull();
      }
    });
  });
});

describe('changing your own password', () => {
  // Nauja with her own password, logged in on two devices
  async function twoDevices(q: Q) {
    const { card } = await newWorkerWithLogin(q);
    const first = (await logIn(q, MAIL, card.o_password))!;
    await q('select change_password(null, $1, $2)', [OWN, first.token]);
    const phone = (await logIn(q, MAIL, OWN))!, laptop = (await logIn(q, MAIL, OWN))!;
    return { phone, laptop };
  }
  it('needs the current password; afterwards only the new one works and the other devices are logged out', async () => {
    await undone(async (q) => {
      const { phone, laptop } = await twoDevices(q);
      const NEXT = 'nine loud yellow trams';
      expect((await q('select change_password($1, $2, $3) as ok', ['not my password', NEXT, phone.token]))[0].ok).toBe(false);
      expect(await alive(q, laptop.token)).toBe(true);                   // nothing happened
      expect((await q('select change_password($1, $2, $3) as ok', [OWN, NEXT, phone.token]))[0].ok).toBe(true);
      expect(await alive(q, phone.token)).toBe(true);
      expect(await alive(q, laptop.token)).toBe(false);
      expect(await logIn(q, MAIL, OWN)).toBeNull();
      expect(await logIn(q, MAIL, NEXT)).not.toBeNull();
      await as(q, 'lina@demo.shiftlex.lt');   // the general manager can read in the log that it happened (never the password)
      expect((await q("select action from audit_log where user_id = $1 and action = 'password.change'", [phone.id])).length).toBe(2);
    });
  });
  it('explains a new password that is too short, the same as before, or the e-mail address', async () => {
    await undone(async (q) => {
      const { phone } = await twoDevices(q);
      const tries: [string, RegExp][] = [['too short', /at least 10 characters/], [OWN, /different from the old one/], [MAIL.toUpperCase(), /must not be your e-mail address/], ['x'.repeat(201), /too long/]];
      for (const [fresh, message] of tries) {
        const error = await refused(q, 'select change_password($1, $2, $3)', [OWN, fresh, phone.token]);
        expect(error?.code, fresh.slice(0, 20)).toBe('SL001');
        expect(error?.message).toMatch(message);
      }
      expect(await logIn(q, MAIL, OWN)).not.toBeNull();                   // still the old password
    });
  });
  it('wrong current passwords are counted like wrong logins', async () => {
    await undone(async (q) => {
      const { phone } = await twoDevices(q);
      for (let i = 0; i < 5; i++) expect((await q('select change_password($1, $2, $3) as ok', [`guess ${i}`, 'nine loud yellow trams', phone.token]))[0].ok).toBe(false);
      expect((await refused(q, 'select change_password($1, $2, $3)', [OWN, 'nine loud yellow trams', phone.token]))?.message).toMatch(/Too many wrong tries/);
    });
  });
  it('the shared logins of the demonstration keep their password, and nobody changes a password without being logged in', async () => {
    await undone(async (q) => {
      const egle = (await as(q, 'egle@demo.shiftlex.lt'))!;
      const error = await refused(q, 'select change_password($1, $2, $3)', ['demo-demo', 'nine loud yellow trams', egle.token]);
      expect(error?.code).toBe('SL001');
      expect(error?.message).toMatch(/shared login of the demonstration/);
      await who(q, null);
      expect((await refused(q, 'select change_password($1, $2, $3)', ['demo-demo', 'nine loud yellow trams', egle.token]))?.message).toBe('Not logged in');
      expect(await as(q, 'egle@demo.shiftlex.lt')).not.toBeNull();
    });
  });
});

describe('what the website itself cannot do', () => {
  it('cannot read logins, sessions or wrong tries, and cannot hand out a one-time password on its own', async () => {
    await undone(async (q) => {
      const lina = (await as(q, 'lina@demo.shiftlex.lt'))!;
      for (const table of ['users', 'sessions', 'login_failures']) {
        expect((await refused(q, `select * from ${table} limit 1`))?.code, table).toBe('42501');   // permission denied
      }
      expect((await refused(q, 'select give_temp_password($1)', [lina.id]))?.code).toBe('42501');
      expect((await refused(q, "update users set email = 'x@logins-test.example' where id = $1", [lina.id]))?.code).toBe('42501');
      // the website's database login is the limited role itself: stepping "back" out of it leads nowhere
      await q('reset role');
      expect((await q('select current_user as u'))[0].u).toBe('shiftlex_app');
      expect((await refused(q, 'select * from users limit 1'))?.code).toBe('42501');
    });
  });
});
