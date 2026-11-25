// "Reset demo" and the Lithuanian Sent messages page (25 Nov 2026): the reset only runs where nothing of anybody's own
// would be deleted (a restaurant that signed up, a login with a real address), only in demo mode and only where the
// website may rebuild its database; the demo fill reports in the manager's language; and the clean demo has story 1
// unplayed (nobody sick, no offer) until the fill button is pressed.
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { resetRefusal } from './demo-reset';
import { SENT_TEXTS } from './sent-texts';

const env: Record<string, string> = {};
for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) { env[line.slice(0, i).trim()] = line.slice(i + 1).trim(); process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim(); }
}
const { asUser } = await import('./db');
const { DEMO_START } = await import('./clock');
const { fillDemoInbox } = await import('./demo-inbox');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

async function as(q: Q, email: string) {
  const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await q("select set_config('app.user_id', $1, true)", [id]);
  return id as string;
}
// as the database owner, in a transaction that is undone: change the data the way somebody's own database looks
async function asOwner(work: (db: pg.Client) => Promise<void>) {
  const url = new URL(env.PG_ADMIN_URL); url.pathname = new URL(env.DATABASE_URL).pathname;
  const db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  try { await db.query('begin'); await work(db); } finally { await db.query('rollback'); await db.end(); }
}
const blockers = async (db: pg.Client) => (await db.query('select demo_reset_blockers() as b')).rows[0].b as string[];

describe('Reset demo', () => {
  it('may run in a database that holds only the demonstration', async () => {
    await asOwner(async (db) => expect(await blockers(db)).toEqual([]));
  });

  it('refuses where somebody has their own restaurant or a login with a real address (like the student’s database)', async () => {
    await asOwner(async (db) => {
      await db.query("update users set email = 'someone@example.com' where email = 'egle@demo.shiftlex.lt'");
      expect(await blockers(db)).toEqual(['real_logins']);
      await db.query("insert into groups (name, is_demo) values ('Own restaurant group', false)");
      expect(await blockers(db)).toEqual(['own_restaurant', 'real_logins']);
    });
  });

  it('says why in plain words, and is refused outside demo mode and online', () => {
    const t = SENT_TEXTS.en;
    expect(resetRefusal({ demo: true, blockers: [], local: true }, true, t)).toBeNull();
    expect(resetRefusal({ demo: false, blockers: [], local: true }, true, t)).toBe(t.onlyDemo);
    expect(resetRefusal({ demo: true, blockers: [], local: true }, false, t)).toBe(t.onlyDemo);
    expect(resetRefusal({ demo: true, blockers: [], local: false }, true, t)).toBe(t.resetOffline);
    expect(resetRefusal({ demo: true, blockers: ['own_restaurant', 'real_logins'], local: true }, true, t))
      .toBe('Not in this database: it also holds your own work, and a reset would delete it. (a restaurant that signed up by itself, logins with real e-mail addresses)');
  });
});

describe('the demo fill and Sent messages in Lithuanian', () => {
  it('has every text in Lithuanian too', () => {
    expect(Object.keys(SENT_TEXTS.lt).sort()).toEqual(Object.keys(SENT_TEXTS.en).sort());
    expect(Object.keys(SENT_TEXTS.lt.step).sort()).toEqual(Object.keys(SENT_TEXTS.en.step).sort());
    expect(SENT_TEXTS.lt.stTest).toBe('bandomasis režimas – iš tikrųjų neišsiųsta');
  });

  it('story 1 is unplayed in the clean demo until the fill button is pressed, then reported in the manager’s language', async () => {
    await expect(asUser(null, async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      await q('update settings set demo_now = $1::timestamptz, demo_saved = null', [DEMO_START]);
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const sick = async () => (await q("select count(*)::int as n from v_shifts where branch = 'B' and kind = 'sick'"))[0].n;
      expect(await sick()).toBe(0);
      const done = await fillDemoInbox(q, { userId: roberta, role: 'manager' }, SENT_TEXTS.lt);
      expect(done[0]).toMatch(/^Pasiūlymas: Jonas serga 2026-10-29; Eglei pasiūlyta jo pamaina\.$/);
      expect(done.filter((d) => d.includes('neatlikta'))).toEqual([]);
      expect(await sick()).toBe(1);
      throw new Error('undo');
    })).rejects.toThrow('undo');
  });
});
