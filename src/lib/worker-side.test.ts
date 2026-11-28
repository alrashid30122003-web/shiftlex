// Worker side, steps 2–8: papers (contract, certificates), annual leave, reminders and the language of the pages.
// As in the story tests, every scene runs as the real demo users inside one transaction that is undone at the end.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { countWorkingDays, daysUntil, leaveClashes, monthSoFar, paidHours, payReason } from './worker';
import { TEXTS, holidayError, texts } from './worker-texts';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { SYSTEM_USER } = await import('./cover');
const { DEMO_START } = await import('./clock');
const { holidayCards, loadMyHoliday, sendHoliday } = await import('./holiday');
const { loadPapers, paperReminders } = await import('./papers');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

// ---------- no database ----------
describe('pay explained', () => {
  const s = (day: string, rate: number, kind = 'planned', start = '10:00:00', end = '22:00:00') => ({ day, rate, kind, start_time: start, end_time: end, break_minutes: 120 });
  it('paid hours leave out the unpaid break; a night shift ends the next morning', () => {
    expect(paidHours(s('2026-11-02', 1))).toBe(10);
    expect(paidHours({ ...s('2026-11-02', 1, 'planned', '22:00:00', '06:00:00'), break_minutes: 0 })).toBe(8);
  });
  it('says why a shift pays more: a public holiday first, then "you agreed to work on your day off"', () => {
    expect(payReason(s('2026-11-01', 2), 'All Saints’ Day')).toEqual({ why: 'holiday', holiday: 'All Saints’ Day' });
    expect(payReason(s('2026-10-29', 2, 'cover'), null)).toEqual({ why: 'dayOff' });
    expect(payReason(s('2026-10-29', 2, 'lent'), null)).toEqual({ why: 'dayOff' });
    expect(payReason(s('2026-10-29', 2), null, true)).toEqual({ why: 'dayOff' });   // hours taken over from a colleague
    expect(payReason(s('2026-10-29', 2), null)).toEqual({ why: 'other' });
    expect(payReason(s('2026-10-29', 1), null)).toBeNull();                           // normal pay needs no explanation
    expect(payReason(s('2026-11-01', 2, 'sick'), 'All Saints’ Day')).toBeNull();
  });
  it('"November so far": hours up to today, how many of them double, and what is still planned', () => {
    const month = [s('2026-11-01', 2), s('2026-11-02', 1), s('2026-11-03', 1, 'sick'), s('2026-11-05', 1), s('2026-11-09', 1), s('2026-12-01', 1)];
    expect(monthSoFar(month, '2026-11', '2026-11-05')).toEqual({ hours: 30, double: 10, planned: 10 });
    expect(monthSoFar(month, '2026-11', '2026-10-31')).toEqual({ hours: 0, double: 0, planned: 40 });
  });
});

describe('holiday arithmetic', () => {
  it('only the worker’s working days between the two dates count', () => {
    const work = ['2026-11-02', '2026-11-03', '2026-11-06', '2026-11-07', '2026-11-08'];
    expect(countWorkingDays(work, '2026-11-02', '2026-11-08')).toBe(5);
    expect(countWorkingDays(work, '2026-11-04', '2026-11-05')).toBe(0);   // two days off
    expect(countWorkingDays(work, '2026-11-03', '2026-11-06')).toBe(2);
    expect(countWorkingDays(work, '2026-11-08', '2026-11-02')).toBe(0);   // dates the wrong way round
  });
  it('warns when two people of one station are on leave on the same day', () => {
    const workers = [{ id: 'a', station_id: 'grill' }, { id: 'b', station_id: 'grill' }, { id: 'c', station_id: 'bar' }];
    const stations = [{ id: 'grill', name: 'Grill' }, { id: 'bar', name: 'Bar' }];
    const leave = (id: string, name: string, day: string, kind = 'leave') => ({ day, kind, worker_id: id, worker: name });
    expect(leaveClashes([leave('a', 'Jonas P.', '2026-11-03'), leave('b', 'Eglė S.', '2026-11-03'), leave('c', 'Rokas N.', '2026-11-03'), leave('a', 'Jonas P.', '2026-11-04')], workers, stations))
      .toEqual([{ day: '2026-11-03', station: 'Grill', names: ['Eglė S.', 'Jonas P.'] }]);
    expect(leaveClashes([leave('a', 'Jonas P.', '2026-11-03'), leave('b', 'Eglė S.', '2026-11-03', 'planned')], workers, stations)).toEqual([]);
  });
  it('days until a paper runs out', () => {
    expect(daysUntil('2026-11-20', '2026-10-31')).toBe(20);
    expect(daysUntil('2026-10-28', '2026-10-31')).toBe(-3);
    expect(daysUntil(null, '2026-10-31')).toBeNull();
  });
});

describe('the worker’s texts (one file, two languages)', () => {
  it('Lithuanian has every text that English has, and both give text, not an empty string', () => {
    expect(Object.keys(TEXTS.lt).sort()).toEqual(Object.keys(TEXTS.en).sort());
    for (const lang of ['en', 'lt'] as const) {
      const t = texts(lang);
      for (const [key, value] of Object.entries(t)) if (typeof value === 'string') expect(value.trim(), `${lang}.${key}`).not.toBe('');
      expect(t.guide).toHaveLength(3);
      expect(Object.keys(t.holidayErrors).sort()).toEqual(Object.keys(TEXTS.en.holidayErrors).sort());
    }
    expect(texts('ru').lang).toBe('en');   // an unknown language falls back to English
  });
  it('dates and sentences read naturally in both', () => {
    expect(TEXTS.en.day('2026-10-30')).toBe('Fri 30 Oct');
    expect(TEXTS.lt.day('2026-10-30')).toBe('Pn, spalio 30 d.');
    expect(TEXTS.en.monthSoFar('November', 84, 12)).toBe('November so far: 84 h, of which 12 h double pay.');
    expect(TEXTS.lt.monthSoFar('Lapkritis', 84, 12)).toBe('Lapkritis iki šiol: 84 val., iš jų 12 val. mokama dvigubai.');
    expect(TEXTS.en.paperExpiresIn('hygiene certificate', 20)).toBe('Your hygiene certificate expires in 20 days — upload the new one here');
    expect(TEXTS.en.sayingNo).toBe('Saying no is fine and is never counted against you.');
    expect(TEXTS.en.sickDone).toBe('Your manager has been told. You don’t need to call anyone. Nobody else sees why.');
    expect(TEXTS.lt.holiday('All Saints’ Day')).toBe('Visų Šventųjų diena');
    // an offer asks about a day as a time ("dirbti ketvirtadienį"), not with the name of the day ("ketvirtadienis")
    expect(TEXTS.en.canYouWork(TEXTS.en.dayWhen('2026-10-29'), '10:00–22:00', 'grill', null))
      .toBe('Can you work Thursday 29 October, 10:00–22:00, at the grill?');
    expect(TEXTS.lt.canYouWork(TEXTS.lt.dayWhen('2026-10-29'), '10:00–22:00', 'Grill', null))
      .toBe('Ar galite dirbti ketvirtadienį, spalio 29 d., 10:00–22:00, vietoje „Grill“?');
    expect(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-30', '2026-10-31', '2026-11-01'].map((d) => TEXTS.lt.dayWhen(d).split(',')[0]))
      .toEqual(['pirmadienį', 'antradienį', 'trečiadienį', 'penktadienį', 'šeštadienį', 'sekmadienį']);
  });
  it('the database’s short error codes become sentences', () => {
    expect(holidayError(TEXTS.en, 'holiday:left:5:3')).toBe('This needs 5 days, but you have only 3 left.');
    expect(holidayError(TEXTS.lt, 'holiday:overlap')).toBe('Dalies šių dienų jau prašėte.');
    expect(holidayError(TEXTS.en, 'something else')).toBe('something else');
  });
});

// ---------- with the database ----------
async function as(q: Q, email: string) {
  const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await q("select set_config('app.user_id', $1, true)", [id]);
  return id as string;
}
const asSystem = (q: Q) => q("select set_config('app.user_id', $1, true)", [SYSTEM_USER]);
// every scene starts on Wed 28 Oct 2026 08:00 (the demo's first day), whatever the local database is set to
async function scene(work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => {
    await as(q, 'lina@demo.shiftlex.lt');
    await q('update settings set demo_now = $1::timestamptz, demo_saved = null', [DEMO_START]);
    await work(q);
    throw new Error('undo');
  })).rejects.toThrow('undo');
}
// A refusal that is expected: checked inside a savepoint, so the scene can go on after it.
async function refused(q: Q, attempt: () => Promise<unknown>, text: string | RegExp) {
  await q('savepoint refused');
  await expect(attempt()).rejects.toThrow(text);
  await q('rollback to savepoint refused');
}
const idOf = async (q: Q, code: string) => (await q('select id from v_workers where code = $1', [code]))[0].id as string;
const inbox = async (q: Q) => (await q("select title from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker()) order by id")).map((n) => n.title as string);
const PDF = Buffer.from('%PDF-1.4 a small test file');
const addFile = (q: Q, worker: string, kind: string, opts: { mime?: string; expires?: string | null; file?: boolean } = {}) =>
  q('select add_worker_file($1, $2, $3, $4, $5, $6) as id', [worker, kind, opts.file === false ? null : 'file.pdf', opts.file === false ? null : opts.mime ?? 'application/pdf',
    opts.file === false ? null : PDF, opts.expires ?? null]);

describe('a worker never sees another worker’s papers, holiday or pay', () => {
  it('files, dates, holiday requests and days left are her own only; another restaurant’s manager sees none of it', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002'), jonas = await idOf(q, 'B-001');
      const [{ id: contract }] = await addFile(q, egle, 'contract');
      await addFile(q, egle, 'hygiene', { expires: '2027-03-01' });
      await addFile(q, jonas, 'hygiene', { expires: '2027-05-01' });
      await as(q, 'egle@demo.shiftlex.lt');
      await sendHoliday(q, egle, '2026-10-29', '2026-10-31');

      // Jonas, a colleague at the same station
      await as(q, 'b-001@demo.shiftlex.lt');
      expect((await q('select worker_id from worker_files')).every((f) => f.worker_id === jonas)).toBe(true);
      expect(await q('select 1 from worker_files where worker_id = $1', [egle])).toEqual([]);
      expect(await q('select 1 from worker_files where id = $1', [contract])).toEqual([]);
      expect((await q('select worker_id from v_paper_dates')).every((f) => f.worker_id === jonas)).toBe(true);
      expect(await q('select 1 from holiday_requests')).toEqual([]);
      expect((await q('select holiday_left($1, 2026) as left', [egle]))[0].left).toBeNull();
      expect(await q("select 1 from v_shifts where worker_code = 'B-002'")).toEqual([]);            // her hours and her pay rate
      expect(await q('select 1 from workers where id = $1', [egle])).toEqual([]);                    // her contract facts
      await refused(q, () => addFile(q, egle, 'hygiene', { expires: '2027-01-01' }), 'Worker not found');
      await refused(q, () => q('select contract_read($1)', [contract]), 'Contract not found');
      expect(await loadPapers(q, egle, '2026-10-28')).toBeNull();

      // Eglė herself: her own things, and she cannot write a contract
      await as(q, 'egle@demo.shiftlex.lt');
      expect((await q('select kind from worker_files order by kind')).map((f) => f.kind)).toEqual(['contract', 'holiday_request', 'hygiene']);
      await refused(q, () => addFile(q, egle, 'contract'), 'Only the manager can add a contract');
      await refused(q, () => q("insert into worker_files (worker_id, kind, uploaded_at) values ($1, 'contract', now())", [egle]), /permission denied/);
      await refused(q, () => q('update worker_files set expires = now() where worker_id = $1', [egle]), /permission denied/);

      // the manager of another restaurant
      await as(q, 'povilas@demo.shiftlex.lt');
      expect(await q('select 1 from worker_files')).toEqual([]);
      expect(await q('select 1 from holiday_requests')).toEqual([]);
      await refused(q, () => addFile(q, egle, 'contract'), 'Worker not found');
      expect((await q('select holiday_left($1, 2026) as left', [egle]))[0].left).toBeNull();

      // her own manager and the general manager do see them
      await as(q, 'roberta@demo.shiftlex.lt');
      expect(await q('select 1 from worker_files where worker_id = $1', [egle])).toHaveLength(3);
      await as(q, 'lina@demo.shiftlex.lt');
      expect(await q('select 1 from worker_files where worker_id = $1', [egle])).toHaveLength(3);
    });
  });
});

describe('my contract', () => {
  it('the manager adds it → the worker is asked to read it → "I’ve read it" saves the time, once; a change asks again', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      await q("update workers set started = '2024-03-01', contract_type = 'permanent' where id = $1", [egle]);
      await refused(q, () => addFile(q, egle, 'contract', { mime: 'text/plain' }), 'Only a PDF or a photo can be added');
      await refused(q, () => addFile(q, egle, 'contract', { file: false }), 'Choose the contract file');
      const [{ id: first }] = await addFile(q, egle, 'contract');

      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Your contract is here — please read it');
      const papers = (await loadPapers(q, egle, '2026-10-28'))!;
      expect(papers.worker).toMatchObject({ station: 'Grill', started: '2024-03-01', contract_type: 'permanent' });
      expect(papers.contracts.map((c) => [c.id, c.read_at])).toEqual([[first, null]]);
      await q('select contract_read($1)', [first]);
      const [read] = await q('select read_at, read_at = app_now() as now from worker_files where id = $1', [first]);
      expect(read.now).toBe(true);
      await refused(q, () => q('select contract_read($1)', [first]), 'Contract not found');   // only once

      // she switches to Lithuanian; the next message is written in Lithuanian
      await q("select set_my_lang('lt')");
      await as(q, 'roberta@demo.shiftlex.lt');
      await q("update settings set demo_now = demo_now + interval '1 hour'");
      await addFile(q, egle, 'contract');
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Jūsų darbo sutartis atnaujinta – prašome perskaityti');
      const after = (await loadPapers(q, egle, '2026-10-28'))!;
      expect(after.contracts).toHaveLength(2);
      expect(after.contracts[0].read_at).toBeNull();          // the new one is on top and not read yet
      expect(after.contracts[1].id).toBe(first);
    });
  });
});

describe('annual leave', () => {
  it('Eglė asks for 29–31 Oct → only her 2 working days count → Roberta approves → the days are holiday and 18 days are left', async () => {
    await scene(async (q) => {
      const egle = await (async () => { await as(q, 'roberta@demo.shiftlex.lt'); return idOf(q, 'B-002'); })();
      await as(q, 'egle@demo.shiftlex.lt');
      const before = await loadMyHoliday(q, egle, '2026-10-28');
      expect(before).toMatchObject({ year: 2026, total: 20, left: 20, used: 0, waiting: 0, free: 20 });
      expect(countWorkingDays(before.workDays, '2026-10-29', '2026-10-31')).toBe(2);      // Thu 29 is her day off
      await sendHoliday(q, egle, '2026-10-29', '2026-10-31');
      const mine = await loadMyHoliday(q, egle, '2026-10-28');
      expect(mine).toMatchObject({ left: 20, waiting: 2, free: 18 });
      expect(mine.requests).toMatchObject([{ from_day: '2026-10-29', to_day: '2026-10-31', days: 2, status: 'waiting' }]);
      // the written request was made automatically: a PDF among her files
      const [file] = await q('select mime, filename, content from worker_files where id = $1', [mine.requests[0].file_id]);
      expect(file.mime).toBe('application/pdf');
      expect(file.filename).toBe('prasymas-atostogos-B-002-2026-10-29.pdf');
      expect(Buffer.from(file.content).subarray(0, 5).toString()).toBe('%PDF-');
      // what cannot be asked
      const fails = async (from: string, to: string) => { await q('savepoint s'); const m = await sendHoliday(q, egle, from, to).then(() => 'sent', (e) => (e as Error).message); await q('rollback to savepoint s'); return m; };
      expect(await fails('2026-10-31', '2026-11-02')).toBe('holiday:overlap');
      expect(await fails('2026-10-27', '2026-10-27')).toBe('holiday:past');
      expect(await fails('2026-10-28', '2026-10-28')).toBe('holiday:none');           // today is her day off
      expect(await fails('2026-12-30', '2027-01-03')).toBe('holiday:year');
      expect(await fails('2026-11-02', '2026-11-01')).toBe('holiday:order');

      // Roberta's card: the two working days, the days left, and who of the grill is free
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Holiday request: Eglė S. (B-002) · 29 Oct – 31 Oct');
      const [branch] = await q("select id from branches where letter = 'B'");
      const [card] = await holidayCards(q, branch.id);
      expect(card).toMatchObject({ worker_name: 'Eglė S.', code: 'B-002', station: 'Grill', days: 2, left: 20 });
      expect(card.days_list.map((d) => d.day)).toEqual(['2026-10-30', '2026-10-31']);
      expect(card.days_list.every((d) => Array.isArray(d.free) && d.alsoOnLeave.length === 0)).toBe(true);
      // a no needs a reason; the manager of another restaurant cannot answer at all
      await q('savepoint s');
      await expect(q('select answer_holiday($1, false, $2)', [card.id, '  '])).rejects.toThrow('Please write the reason');
      await q('rollback to savepoint s');
      await as(q, 'povilas@demo.shiftlex.lt');
      await q('savepoint s');
      await expect(q('select answer_holiday($1, true, null)', [card.id])).rejects.toThrow('Request not found');
      await q('rollback to savepoint s');

      await q("select set_config('app.user_id', $1, true)", [roberta]);
      const [{ r }] = await q('select answer_holiday($1, true, null) as r', [card.id]);
      expect(r).toBe('Eglė S.’s holiday 29.10–31.10 is approved: 2 working days became leave. 18 days left this year.');
      expect(await holidayCards(q, branch.id)).toEqual([]);

      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Holiday approved · 29.10–31.10 · 18 days left');
      expect((await q("select day::text as day, kind from v_shifts where worker_id = $1 and day between '2026-10-29' and '2026-10-31' order by day", [egle])))
        .toEqual([{ day: '2026-10-30', kind: 'leave' }, { day: '2026-10-31', kind: 'leave' }]);
      expect(await loadMyHoliday(q, egle, '2026-10-28')).toMatchObject({ left: 18, used: 2, waiting: 0, free: 18 });
    });
  });

  it('a no carries the manager’s reason to the worker; more days than are left cannot be asked', async () => {
    await scene(async (q) => {
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      await q('update workers set leave_days = 1 where id = $1', [egle]);
      await as(q, 'egle@demo.shiftlex.lt');
      await q('savepoint s');
      await expect(sendHoliday(q, egle, '2026-10-30', '2026-10-31')).rejects.toThrow('holiday:left:2:1');
      await q('rollback to savepoint s');
      await sendHoliday(q, egle, '2026-10-30', '2026-10-30');
      await q("select set_config('app.user_id', $1, true)", [roberta]);
      const [req] = await q("select id from holiday_requests where status = 'waiting'");
      expect((await q('select answer_holiday($1, false, $2) as r', [req.id, 'Jonas is away that week']))[0].r).toContain('You said no');
      await q('savepoint s');
      await expect(q('select answer_holiday($1, true, null)', [req.id])).rejects.toThrow('already answered');
      await q('rollback to savepoint s');
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Holiday request 30.10–30.10: your manager said no');
      expect((await loadMyHoliday(q, egle, '2026-10-28')).requests).toMatchObject([{ status: 'refused', comment: 'Jonas is away that week' }]);
      expect((await q("select kind from v_shifts where worker_id = $1 and day = '2026-10-30'", [egle]))[0].kind).toBe('planned');   // nothing changed in her week
    });
  });
});

describe('a wrong file can be removed', () => {
  it('the manager removes it for good: the file and its "please read" message are gone, the one before counts again; nobody else can', async () => {
    await scene(async (q) => {
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      const [{ id: right }] = await addFile(q, egle, 'contract');
      await q("update settings set demo_now = demo_now + interval '1 hour'");
      const [{ id: wrong }] = await addFile(q, egle, 'contract');                 // the wrong PDF, added by mistake
      await addFile(q, egle, 'hygiene', { file: false, expires: '2027-01-10' });
      await q("update settings set demo_now = demo_now + interval '1 hour'");
      const [{ id: wrongDate }] = await addFile(q, egle, 'hygiene', { file: false, expires: '2029-09-09' });

      // the worker cannot remove anything, nor can a colleague or the manager of another restaurant
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toEqual(['Your contract is here — please read it', 'Your contract was updated — please read it']);
      await refused(q, () => q('select remove_worker_file($1)', [wrong]), 'File not found');
      await refused(q, () => q('delete from worker_files where id = $1', [wrong]), /permission denied/);
      await as(q, 'b-001@demo.shiftlex.lt');
      await refused(q, () => q('select remove_worker_file($1)', [wrong]), 'File not found');
      await as(q, 'povilas@demo.shiftlex.lt');
      await refused(q, () => q('select remove_worker_file($1)', [wrong]), 'File not found');

      await q("select set_config('app.user_id', $1, true)", [roberta]);
      expect((await q('select remove_worker_file($1) as r', [wrong]))[0].r).toBe('The contract file “file.pdf” of Eglė S. was removed.');
      expect((await q('select remove_worker_file($1) as r', [wrongDate]))[0].r).toBe('The hygiene certificate of Eglė S. was removed.');
      await refused(q, () => q('select remove_worker_file($1)', [wrong]), 'File not found');   // it is really gone
      // what stays is one line in the change log, without the file itself
      await as(q, 'lina@demo.shiftlex.lt');
      const [log] = await q("select detail from audit_log where action = 'worker_file.remove' and detail->>'file' = $1", [wrong]);
      expect(log.detail).toMatchObject({ kind: 'contract', filename: 'file.pdf', had_been_read: false });
      expect(JSON.stringify(log.detail)).not.toContain('content');

      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toEqual(['Your contract is here — please read it']);   // the message about the wrong file went with it
      const papers = (await loadPapers(q, egle, '2026-10-28'))!;
      expect(papers.contracts.map((c) => c.id)).toEqual([right]);
      expect(papers.papers.find((p) => p.kind === 'hygiene')).toMatchObject({ expires: '2027-01-10' });   // the date before counts again

      // the written holiday request belongs to its request and stays
      await sendHoliday(q, egle, '2026-10-30', '2026-10-30');
      const [{ file_id }] = await q('select file_id from holiday_requests');
      await q("select set_config('app.user_id', $1, true)", [roberta]);
      await refused(q, () => q('select remove_worker_file($1)', [file_id]), 'stays with its request');
    });
  });
});

describe('reminders about papers that run out', () => {
  it('one Inbox message at 60 days and one at 30 days, in the worker’s language, never twice', async () => {
    await scene(async (q) => {
      await asSystem(q);
      await paperReminders(q);                                   // whatever the demo data already has is sent first
      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      await addFile(q, egle, 'hygiene', { file: false, expires: '2026-12-12' });   // 45 days after Wed 28 Oct
      await q('savepoint s');
      await expect(q('select send_paper_reminders()')).rejects.toThrow('Not allowed');   // only the system's timer may run it
      await q('rollback to savepoint s');

      await asSystem(q);
      expect(await paperReminders(q)).toEqual(['1 reminder about papers that run out soon']);
      expect(await paperReminders(q)).toEqual([]);
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Your hygiene certificate expires in 45 days — upload the new one');
      const papers = (await loadPapers(q, egle, '2026-10-28'))!.papers;
      expect(papers.find((p) => p.kind === 'hygiene')).toMatchObject({ expires: '2026-12-12', days: 45, has_file: false });
      expect(papers.map((p) => p.kind)).toEqual(['hygiene', 'first_aid']);         // no residence permit line: she does not need one
      await q("select set_my_lang('lt')");

      await asSystem(q);
      await q("update settings set demo_now = demo_now + interval '16 days'");     // 29 days left
      expect(await paperReminders(q)).toHaveLength(1);
      expect(await paperReminders(q)).toEqual([]);
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Jūsų higienos pažymėjimas baigs galioti po 29 d. – įkelkite naują');

      // she adds a photo of the new certificate herself: the manager is told, and no reminder is due any more
      await addFile(q, egle, 'hygiene', { mime: 'image/jpeg', expires: '2028-01-15' });
      await as(q, 'roberta@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Eglė S. (B-002) added a new paper: hygiene certificate');
      await asSystem(q);
      expect(await paperReminders(q)).toEqual([]);
    });
  });
});

describe('the language of the worker’s pages', () => {
  it('is remembered with the login; only known languages are accepted', async () => {
    await scene(async (q) => {
      await as(q, 'egle@demo.shiftlex.lt');
      expect((await q('select lang from profiles where user_id = app_user()'))[0].lang).toBe('en');
      await q("select set_my_lang('lt')");
      expect((await q('select lang from profiles where user_id = app_user()'))[0].lang).toBe('lt');
      await q('savepoint s');
      await expect(q("select set_my_lang('ru')")).rejects.toThrow('Unknown language');
      await q('rollback to savepoint s');
      await as(q, 'b-001@demo.shiftlex.lt');                    // her choice changes nobody else's
      expect((await q('select lang from profiles where user_id = app_user()'))[0].lang).toBe('en');
    });
  });
});
