// Security tests against the real local database (needs PostgreSQL running and `npm run db:reset` done once).
// They prove the rules live in the database: whatever the website asks, PostgreSQL only returns what the role may see.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');

// Log in like the website does and return the user's id.
async function idFor(email: string, password = 'demo-demo') {
  return asUser(null, async (q) => {
    const [{ token }] = await q('select login($1, $2) as token', [email, password]);
    if (!token) return null;
    const [{ id }] = await q('select user_for_session($1) as id', [token]);
    return id as string;
  });
}
// Runs work and then undoes it, so tests never change the demo data.
async function andUndo(userId: string, work: Parameters<typeof asUser>[1]) {
  await expect(asUser(userId, async (q) => { await work(q); throw new Error('undo'); })).rejects.toThrow('undo');
}

// Adding a worker waits when another test file is adding one to the same restaurant at that moment (the next code
// is given one at a time), so these tests get more time than the usual 5 seconds.
vi.setConfig({ testTimeout: 30_000 });

describe('logging in', () => {
  it('accepts the right password and refuses a wrong one', async () => {
    expect(await idFor('roberta@demo.shiftlex.lt')).toBeTruthy();
    expect(await idFor('roberta@demo.shiftlex.lt', 'wrong')).toBeNull();
    // A right login wipes the counted wrong try. Without this the record stays in the database, every later login as
    // Roberta (in any test file) waits for it, and two files that also add workers can lock each other (deadlock).
    expect(await idFor('roberta@demo.shiftlex.lt')).toBeTruthy();
  });
  it('the website cannot read password hashes', async () => {
    await expect(asUser(null, (q) => q('select * from users'))).rejects.toThrow(/permission denied/);
  });
  it('without a login nothing comes back', async () => {
    expect(await asUser(null, (q) => q('select * from workers'))).toHaveLength(0);
  });
});

describe('worker Eglė (B-002)', () => {
  it('sees only herself and only her own + open shifts', async () => {
    const egle = (await idFor('egle@demo.shiftlex.lt'))!;
    const workers = await asUser(egle, (q) => q('select code from v_workers'));
    expect(workers.map((w) => w.code)).toEqual(['B-002']);
    const shifts = await asUser(egle, (q) => q('select worker_code, branch from v_shifts'));
    expect(shifts.every((s) => s.worker_code === 'B-002' || s.worker_code === null)).toBe(true);
    expect(shifts.every((s) => s.branch === 'B')).toBe(true);
  });
  it('cannot change a shift (row-level security leaves 0 rows to update)', async () => {
    const egle = (await idFor('egle@demo.shiftlex.lt'))!;
    expect(await asUser(egle, (q) => q("update shifts set note = 'x' returning id"))).toHaveLength(0);
  });
});

describe('manager Roberta (branch B)', () => {
  it('sees the 18 workers of branch B and nobody else', async () => {
    const roberta = (await idFor('roberta@demo.shiftlex.lt'))!;
    const workers = await asUser(roberta, (q) => q('select branch from v_workers'));
    expect(workers).toHaveLength(18);
    expect(workers.every((w) => w.branch === 'B')).toBe(true);
  });
  it('cannot add a worker to branch A', async () => {
    const roberta = (await idFor('roberta@demo.shiftlex.lt'))!;
    await expect(asUser(roberta, (q) => q("insert into workers (branch_id, full_name) select id, 'X' from branches where letter = 'A'")))
      .rejects.toThrow(/row-level security/);
  });
  it('a new worker gets the next code automatically (B-019)', async () => {
    const roberta = (await idFor('roberta@demo.shiftlex.lt'))!;
    await andUndo(roberta, async (q) => {
      const [w] = await q("insert into workers (branch_id, full_name) select id, 'Marta K.' from branches where letter = 'B' returning id");
      const [v] = await q('select code from v_workers where id = $1', [w.id]);
      expect(v.code).toBe('B-019');
    });
  });
  it('cannot delete anything', async () => {
    const roberta = (await idFor('roberta@demo.shiftlex.lt'))!;
    await expect(asUser(roberta, (q) => q('delete from shifts'))).rejects.toThrow(/permission denied/);
    await expect(asUser(roberta, (q) => q('delete from workers'))).rejects.toThrow(/permission denied/);
  });
});

describe('general manager', () => {
  it('sees all three branches', async () => {
    const gm = (await idFor('lina@demo.shiftlex.lt'))!;
    const rows = await asUser(gm, (q) => q('select distinct branch from v_workers order by branch'));
    expect(rows.map((r) => r.branch)).toEqual(['A', 'B', 'C']);
  });
  it('every change is written to the audit log by the database', async () => {
    const gm = (await idFor('lina@demo.shiftlex.lt'))!;
    await andUndo(gm, async (q) => {
      await q("update workers set phone = '+37060000000' where seq = 1 and branch_id = (select id from branches where letter = 'B')");
      const [log] = await q("select action, user_id from audit_log order by id desc limit 1");
      expect(log).toEqual({ action: 'workers.update', user_id: gm });
    });
  });
});
