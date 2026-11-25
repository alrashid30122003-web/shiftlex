// The worker's Documents page (25 Nov 2026): the checklist (✔ valid / ⚠ expires in N days / ✘ missing, needing action
// first), the health check and safety briefing the manager enters, the first-aid certificate, the job and start date,
// "My records", and — most important — that nobody but the worker and her managers opens her files, and every opening
// is written down. Database scenes run as the real demo users on Wed 28 Oct 2026 and are undone at the end.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { itemFor, remindOn, sortItems } from './papers';
import { TEXTS } from './worker-texts';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { SYSTEM_USER, rankCandidates, sendOffer } = await import('./cover');
const { DEMO_START } = await import('./clock');
const { loadPapers, paperReminders } = await import('./papers');
const { loadRecords } = await import('./records');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

async function as(q: Q, email: string) {
  const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await q("select set_config('app.user_id', $1, true)", [id]);
  return id as string;
}
async function scene(work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => {
    await as(q, 'lina@demo.shiftlex.lt');
    await q('update settings set demo_now = $1::timestamptz, demo_saved = null', [DEMO_START]);
    await work(q);
    throw new Error('undo');
  })).rejects.toThrow('undo');
}
async function refused(q: Q, attempt: () => Promise<unknown>, text: string | RegExp) {
  await q('savepoint refused');
  await expect(attempt()).rejects.toThrow(text);
  await q('rollback to savepoint refused');
}
const idOf = async (q: Q, code: string) => (await q('select id from v_workers where code = $1', [code]))[0].id as string;
const PDF = Buffer.from('%PDF-1.4 a small test file');
const TODAY = '2026-10-28';

describe('the checklist, without the database', () => {
  it('✔ / ⚠ / ✘ from the date, and the next reminder 60 (else 30) days before', () => {
    expect(itemFor('hygiene', 'worker', { date: null }, TODAY).status).toBe('missing');
    expect(itemFor('hygiene', 'worker', { date: '2027-03-01' }, TODAY)).toMatchObject({ status: 'valid', remindOn: '2026-12-31' });
    expect(itemFor('hygiene', 'worker', { date: '2026-12-12' }, TODAY)).toMatchObject({ status: 'soon', days: 45, remindOn: '2026-11-12' });   // 60 days before has passed
    expect(itemFor('hygiene', 'worker', { date: '2026-11-17' }, TODAY)).toMatchObject({ status: 'soon', days: 20, remindOn: null });
    expect(itemFor('hygiene', 'worker', { date: '2026-10-20' }, TODAY)).toMatchObject({ status: 'expired', days: -8 });
    expect(itemFor('contract', 'manager', { date: null, present: true }, TODAY).status).toBe('valid');       // a permanent contract has no last day
    expect(itemFor('contract', 'manager', { date: null, present: false }, TODAY).status).toBe('missing');
    expect(remindOn('2026-12-31', TODAY)).toBe('2026-11-01');
  });
  it('needing action first: missing and ran out, then the soonest, then valid', () => {
    const items = sortItems([
      itemFor('contract', 'manager', { date: null, present: true }, TODAY),
      itemFor('health', 'manager', { date: '2027-05-01' }, TODAY),
      itemFor('hygiene', 'worker', { date: '2026-11-17' }, TODAY),
      itemFor('first_aid', 'worker', { date: null }, TODAY),
      itemFor('safety', 'manager', { date: '2026-12-01' }, TODAY),
      itemFor('permit', 'worker', { date: '2026-10-01' }, TODAY),
    ]);
    expect(items.map((i) => `${i.kind}:${i.status}`)).toEqual(['first_aid:missing', 'permit:expired', 'hygiene:soon', 'safety:soon', 'contract:valid', 'health:valid']);
  });
  it('the words', () => {
    expect(TEXTS.en.missingPhoto).toBe('Missing. Take a photo of your certificate and enter the date it expires.');
    expect(TEXTS.en.remindOn('12 Nov 2026')).toBe('We’ll remind you on 12 Nov 2026');
    expect(TEXTS.en.jobLine(TEXTS.en.jobName('cook'), 'Grill')).toBe('Cook · Grill station');
    expect(TEXTS.en.monthLine('October 2026', 168, 12)).toBe('October 2026: 168 h, 12 h double pay');
    expect(TEXTS.en.filesPrivate).toBe('Only you and your managers can open these files. Every view is logged.');
    expect(TEXTS.en.contractUpdated).toBe('Your contract was updated');
  });
});

describe('a worker cannot open another worker’s documents', () => {
  it('only Eglė, her managers and the general manager open her file; every opening is written down', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      const [{ id: file }] = await q("select add_worker_file($1, 'contract', 'sutartis.pdf', 'application/pdf', $2, null) as id", [egle, PDF]);
      const opens = async () => q<{ ok: boolean }>('select log_file_view($1) as ok', [file]).then((r) => r[0].ok);
      const reads = async () => q('select 1 from worker_files where id = $1 and content is not null', [file]);

      for (const email of ['b-001@demo.shiftlex.lt', 'b-003@demo.shiftlex.lt', 'povilas@demo.shiftlex.lt', 'jovita@demo.shiftlex.lt']) {
        await as(q, email);                               // a colleague, another station, two other restaurants' managers
        expect(await opens(), email).toBe(false);
        expect(await reads(), email).toEqual([]);
      }
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await opens()).toBe(true);
      expect(await reads()).toHaveLength(1);
      await as(q, 'lina@demo.shiftlex.lt');
      expect(await opens()).toBe(true);
      // written down: two openings (Eglė, Lina); the refused tries leave nothing
      const log = await q("select detail->>'kind' as kind from audit_log where action = 'worker_file.view' and detail->>'file' = $1", [file]);
      expect(log.map((r) => r.kind)).toEqual(['contract', 'contract']);
      await as(q, 'egle@demo.shiftlex.lt');
      expect((await q('select o_who from views_of_my_files()')).map((r) => r.o_who).sort()).toEqual(['Eglė S.', 'Lina']);
      await as(q, 'b-001@demo.shiftlex.lt');
      expect(await q('select 1 from views_of_my_files()')).toEqual([]);       // Jonas sees only who opened HIS files
    });
  });
});

describe('the checklist on the Documents page', () => {
  it('job and start date are filled in; all items start missing; a non-EU worker also needs a residence permit', async () => {
    await scene(async (q) => {
      await as(q, 'egle@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      const p = (await loadPapers(q, egle, TODAY))!;
      expect(p.worker).toMatchObject({ job: 'cook', station: 'Grill' });
      expect(p.worker.started).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(p.items.map((i) => `${i.kind}:${i.status}`)).toEqual(['contract:missing', 'health:missing', 'hygiene:missing', 'first_aid:missing', 'safety:missing']);
      await as(q, 'roberta@demo.shiftlex.lt');
      const [nonEu] = await q("select id from v_workers where branch = 'B' and citizenship <> 'EU' limit 1");
      expect((await loadPapers(q, nonEu.id, TODAY))!.items.map((i) => i.kind)).toContain('permit');
    });
  });

  it('the manager enters the health check and the briefing; the worker adds the first-aid photo; the order follows', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      expect((await q("select set_worker_check($1, 'health', '2026-03-01', null) as n", [egle]))[0].n).toBe('2027-03-01');   // one year, VERIFY
      await q("select set_worker_check($1, 'safety', '2026-01-10', '2026-12-01')", [egle]);
      await refused(q, () => q("select set_worker_check($1, 'health', '2026-11-30', null)", [egle]), 'cannot be in the future');
      await q("select add_worker_file($1, 'contract', 's.pdf', 'application/pdf', $2, null)", [egle, PDF]);
      await as(q, 'povilas@demo.shiftlex.lt');
      await refused(q, () => q("select set_worker_check($1, 'health', '2026-03-01', null)", [egle]), 'Worker not found');
      await as(q, 'egle@demo.shiftlex.lt');
      await refused(q, () => q("select set_worker_check($1, 'health', '2026-03-01', null)", [egle]), 'Worker not found');   // not hers to enter
      await refused(q, () => q("select add_worker_file($1, 'health', 'x.jpg', 'image/jpeg', $2, '2027-01-01')", [egle, PDF]), 'Unknown kind of paper');
      await q("select add_worker_file($1, 'first_aid', 'pp.jpg', 'image/jpeg', $2, '2026-11-17')", [egle, PDF]);
      const items = (await loadPapers(q, egle, TODAY))!.items;
      expect(items.map((i) => `${i.kind}:${i.status}`)).toEqual(['hygiene:missing', 'first_aid:soon', 'safety:soon', 'contract:valid', 'health:valid']);
      expect(items.find((i) => i.kind === 'health')).toMatchObject({ done: '2026-03-01', date: '2027-03-01', remindOn: '2026-12-31' });
    });
  });

  it('reminders: the health check says the manager arranges it; a photo item asks for the new photo', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      await q("select set_worker_check($1, 'health', '2025-12-12', '2026-12-12')", [egle]);        // 45 days ahead
      await q("select add_worker_file($1, 'first_aid', null, null, null, '2026-11-27')", [egle]);  // 30 days ahead
      await q("select set_config('app.user_id', $1, true)", [SYSTEM_USER]);
      await paperReminders(q);
      await as(q, 'egle@demo.shiftlex.lt');
      const msgs = await q("select title, link from notifications where channel = 'inbox' and to_worker = my_worker() order by id");
      expect(msgs).toEqual(expect.arrayContaining([
        { title: 'Your health check is due in 45 days', link: '/papers#checks' },
        { title: 'Your first-aid certificate expires in 30 days — upload the new one', link: '/papers#documents' },
      ]));
    });
  });
});

describe('My records', () => {
  it('her accepted extra shift and her hours by month, with double pay', async () => {
    await scene(async (q) => {
      await as(q, 'b-001@demo.shiftlex.lt');
      const open = (await q("select report_sick((select id from v_shifts where worker_code = 'B-001' and day = '2026-10-29')) as id"))[0].id;
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      await sendOffer(q, cover.id, (await rankCandidates(q, cover.id)).find((c) => c.id === egle)!.id, { userId: roberta, role: 'manager' });
      await as(q, 'egle@demo.shiftlex.lt');
      await q("select answer_offer((select id from offers where status = 'pending'), true)");
      const rec = await loadRecords(q, egle, '2026-10-31');
      expect(rec.offers).toMatchObject([{ day: '2026-10-29', start: '10:00', end: '22:00', rate: 2 }]);
      const october = rec.months.find((m) => m.month === '2026-10')!;
      expect(october.double).toBe(10);
      expect(october.hours).toBeGreaterThan(10);
      await as(q, 'b-001@demo.shiftlex.lt');
      const jonas = await idOf(q, 'B-001');
      expect((await loadRecords(q, jonas, '2026-10-31')).offers).toEqual([]);   // only her own
    });
  });
});
