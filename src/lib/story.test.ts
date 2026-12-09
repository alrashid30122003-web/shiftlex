// The step 4 "done when": both demo stories run end to end against the real database, as the real users,
// inside one transaction that is undone at the end (the demo data is never changed by tests).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { SYSTEM_USER, coverOffers, rankCandidates, runEscalation, sendNextOffer, sendOffer, approveOffer } = await import('./cover');
const { closeMonth } = await import('./month');
const { generateWeek, patternReport } = await import('./rotation');
const { DEMO_START, getClock, setClockMode } = await import('./clock');
const { publishWeek } = await import('./publish');
const { escalateIfReal } = await import('./ticker');
const { archiveWorker, unarchiveWorker, workersForWeek } = await import('./archive');
const { BUSY_REMINDER_TITLE, busyDays, lastBusyDay, mondayReminder, need, removeBusyDays, saveBusyDays } = await import('./busy');
const { HOLIDAYS, addDays, dayLabel, isoDow } = await import('./dates');
const { LEAVE_COLUMNS, addMakeup, approveLeave, refuseLeave, uncovered, waitingCards } = await import('./leave');
const { loadMonth } = await import('./month');
const { actStatus, loadActs } = await import('./acts');
const { lendingActPdf } = await import('./documents');
const { default: ExcelJS } = await import('exceljs');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];

// Database tests wait their turn while all test files run at once (each alone takes about 1 s), so they get
// 30 seconds instead of vitest's 5, like the other database test files.
vi.setConfig({ testTimeout: 30_000 });

// switch the person the database thinks is asking (as the website does at the start of each request)
async function as(q: Q, email: string) {
  const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await q("select set_config('app.user_id', $1, true)", [id]);
  return id as string;
}
const asSystem = (q: Q) => q("select set_config('app.user_id', $1, true)", [SYSTEM_USER]);
const shiftOf = async (q: Q, code: string, day: string) => (await q('select id from v_shifts where worker_code = $1 and day = $2', [code, day]))[0].id;
const inbox = async (q: Q) => (await q("select title from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker())")).map((n) => n.title);
const clock = (q: Q, minutes: number) => q('update settings set demo_now = demo_now + make_interval(mins => $1)', [minutes]);
// The stories happen on Wed 28 Oct 2026, whatever the local database is set to (real date or demo mode):
// the clock is put there first, inside the same transaction that is undone at the end.
async function story(work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => {
    await as(q, 'lina@demo.shiftlex.lt');
    await q('update settings set demo_now = $1::timestamptz, demo_saved = null', [DEMO_START]);
    await q("select set_config('app.user_id', '', true)");
    await work(q);
    throw new Error('undo');
  })).rejects.toThrow('undo');
}

describe('Jonas → Eglė (branch B, grill, Thu 29 Oct)', () => {
  it('sick report → ranked candidates → escalation → auto-offer → Eglė accepts on her phone', async () => {
    await story(async (q) => {
      // Wed 28 Oct 08:00 — Jonas reports sick for Thursday on his phone
      await as(q, 'b-001@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [await shiftOf(q, 'B-001', '2026-10-29')]))[0].id;

      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      expect(await inbox(q)).toContain('Sick: Jonas P. (B-001) · Thu 29 Oct');
      const [deadline] = await q("select due from deadlines where kind = 'NP-SD2'");
      expect(deadline.due).toBe('2026-11-03');                                // end of October is Sat 31; Sun 1 and Mon 2 Nov are holidays
      const ranked = await rankCandidates(q, cover.id);
      expect(ranked.slice(0, 2).map((c) => [c.code, c.tier])).toEqual([['B-002', 1], ['B-006', 2]]);   // Eglė, then Lukas
      // After the own restaurant: the grill cooks of the other restaurants. Their order follows the hours planned there,
      // which change when those restaurants plan their weeks, so the test does not fix it.
      const lend = ranked.slice(2);
      expect(lend.every((c) => c.tier === 3)).toBe(true);
      expect(lend.map((c) => c.code).sort()).toEqual(['A-001', 'A-002', 'C-001', 'C-002']);
      expect(lend.map((c) => c.problems.length)).toEqual([...lend.map((c) => c.problems.length)].sort((x, y) => x - y));   // people without a law problem first
      expect(ranked.slice(0, 2).every((c) => c.problems.length === 0)).toBe(true);

      // Roberta does nothing. 30 min → reminder SMS; 1 h → the system offers to candidate 1 itself
      await clock(q, 30); await asSystem(q);
      expect(await runEscalation(q)).toEqual(['reminder for B-GR Thu 29']);
      await clock(q, 30); await asSystem(q);
      expect((await runEscalation(q))[0]).toBe('Offer sent to Eglė S. (B-002).');

      // Eglė accepts on her phone → the shift is hers as cover at 2×
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Shift offer: B-GR Thu 29 Oct 10:00–22:00');
      const [offer] = await q("select id from offers where status = 'pending'");
      expect((await q('select answer_offer($1, true) as r', [offer.id]))[0].r).toBe('accepted');

      await q("select set_config('app.user_id', $1, true)", [roberta]);
      const [shift] = await q('select worker_code, kind, rate from v_shifts where id = $1', [open]);
      expect(shift).toEqual({ worker_code: 'B-002', kind: 'cover', rate: 2 });
      const events = (await q('select what, automatic from cover_events where cover_id = $1 order by id', [cover.id]));
      expect(events.map((e) => e.what)).toEqual([
        'Jonas P. (B-001) reported sick for Thu 29 Oct. Shift B-GR opened.',
        'Reminder SMS to the manager (30 min, nobody asked yet).',
        'Manager did not act within 1 h — the system offers to candidate 1.',
        'Offer sent to Eglė S. (B-002) · pair partner, rest day. Reply within 2 h.',
        'Eglė S. (B-002) accepted — written consent, paid 2×.',
      ]);
      expect(events.filter((e) => e.automatic)).toHaveLength(3);
      expect(await inbox(q)).toContain('Covered: B-GR Thu 29 Oct by Eglė S.');
    });
  });
});

describe('Branch C: Eimantas sick → Rita declines → Paulius lent from B', () => {
  it('lending needs Manager B’s approval and is logged as lent at 2×', async () => {
    await story(async (q) => {
      await as(q, 'c-003@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [await shiftOf(q, 'C-003', '2026-10-29')]))[0].id;

      const povilas = await as(q, 'povilas@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const rita = (await rankCandidates(q, cover.id)).find((c) => c.code === 'C-004')!;
      expect(await sendOffer(q, cover.id, rita.id, { userId: povilas, role: 'manager' })).toBe('Offer sent to Rita S. (C-004).');

      // Rita declines — free; nobody else in C can do the fryer, so the system says so
      await as(q, 'c-004@demo.shiftlex.lt');
      const [offer] = await q("select id from offers where status = 'pending'");
      expect((await q('select answer_offer($1, false) as r', [offer.id]))[0].r).toBe('declined');
      await asSystem(q);
      expect(await sendNextOffer(q, cover.id, { userId: SYSTEM_USER, role: 'gm' })).toContain('No more candidates in branch C');

      // Povilas asks branch B to lend Paulius → Roberta must approve (another company)
      await q("select set_config('app.user_id', $1, true)", [povilas]);
      const paulius = (await rankCandidates(q, cover.id)).find((c) => c.code === 'B-004')!;
      expect(paulius.tier).toBe(3);
      expect(await sendOffer(q, cover.id, paulius.id, { userId: povilas, role: 'manager' })).toContain('Manager B has been asked');
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Approval needed: lend Paulius D. (B-004) to branch C');
      const [request] = await q("select id from offers where status = 'awaiting_approval'");
      expect((await approveOffer(q, request.id, true, { userId: roberta, role: 'manager' })).msg).toContain('Approved');

      await as(q, 'b-004@demo.shiftlex.lt');
      const [sent] = await q("select id from offers where status = 'pending'");
      expect((await q('select answer_offer($1, true) as r', [sent.id]))[0].r).toBe('accepted');

      await q("select set_config('app.user_id', $1, true)", [povilas]);
      const [shift] = await q('select worker, worker_code, kind, rate from v_shifts where id = $1', [open]);
      expect(shift).toEqual({ worker: 'Paulius D.', worker_code: 'B-004', kind: 'lent', rate: 2 });
    });
  });
});

describe('who may do what', () => {
  it('a worker cannot report someone else sick or answer someone else’s offer', async () => {
    await story(async (q) => {
      await asSystem(q);
      const jonas = await shiftOf(q, 'B-001', '2026-10-29');
      await as(q, 'egle@demo.shiftlex.lt');
      await expect(q('select report_sick($1)', [jonas])).rejects.toThrow('Not allowed');
    });
  });
});

describe('Month end: October closes (branch B)', () => {
  it('after both stories Roberta closes October: 3 files and one hours act, the Excel opens, later changes are corrections', async () => {
    await story(async (q) => {
      // story 1: Jonas sick on Thursday, Eglė covers at 2×
      await as(q, 'b-001@demo.shiftlex.lt');
      const openB = (await q('select report_sick($1) as id', [await shiftOf(q, 'B-001', '2026-10-29')]))[0].id;
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const [coverB] = await q('select id from covers where open_shift_id = $1', [openB]);
      const egle = (await rankCandidates(q, coverB.id)).find((c) => c.code === 'B-002')!;
      await sendOffer(q, coverB.id, egle.id, { userId: roberta, role: 'manager' });
      await as(q, 'egle@demo.shiftlex.lt');
      await q('select answer_offer((select id from offers where status = $1), true)', ['pending']);
      // story 2: branch C borrows Paulius for Thursday at 2×
      await as(q, 'c-003@demo.shiftlex.lt');
      const openC = (await q('select report_sick($1) as id', [await shiftOf(q, 'C-003', '2026-10-29')]))[0].id;
      const povilas = await as(q, 'povilas@demo.shiftlex.lt');
      const [coverC] = await q('select id from covers where open_shift_id = $1', [openC]);
      const paulius = (await rankCandidates(q, coverC.id)).find((c) => c.code === 'B-004')!;
      await sendOffer(q, coverC.id, paulius.id, { userId: povilas, role: 'manager' });
      await q("select set_config('app.user_id', $1, true)", [roberta]);
      await approveOffer(q, (await q("select id from offers where status = 'awaiting_approval'"))[0].id, true, { userId: roberta, role: 'manager' });
      await as(q, 'b-004@demo.shiftlex.lt');
      await q('select answer_offer((select id from offers where status = $1), true)', ['pending']);

      // Wed 28 Oct: too early to close
      await q("select set_config('app.user_id', $1, true)", [roberta]);
      const who = { userId: roberta, name: 'Roberta' };
      expect(await closeMonth(q, who, 'B', '2026-10')).toContain('can be closed from 2026-10-31');

      // Sat 31 Oct 18:00: Roberta closes October
      await clock(q, 3 * 24 * 60 + 10 * 60);
      expect(await closeMonth(q, who, 'B', '2026-10')).toContain('is closed. 4 documents were made and sent to accountant@demo.shiftlex.lt');
      expect(await closeMonth(q, who, 'B', '2026-10')).toContain('already closed');
      const docs = await q("select kind, filename, mime, content from documents where month = '2026-10-01' order by kind");
      expect(docs.map((d) => d.kind)).toEqual(['np-sd2', 'payroll', 'timesheet']);

      // exactly one hours act, B → C, with one line: Paulius's Thursday in branch C, 10 paid hours (12 at work, 2 h unpaid
      // break) at double pay, and the time he accepted it in ShiftLex
      const acts = await loadActs(q);
      expect(acts.map((a) => [a.number, a.from.letter, a.to.letter, a.month, a.hours])).toEqual([['B-C-2026-10', 'B', 'C', '2026-10', 10]]);
      expect(acts[0].lines).toEqual([{ day: '2026-10-29', code: 'B-004', name: 'Paulius D.', zone: 'C-FR', start: '10:00', end: '22:00', hours: 10, rate: 2, accepted: '2026-10-28 08:00' }]);
      expect(actStatus(acts[0])).toBe('waiting for Manager B and Manager C');
      expect(Buffer.from((await lendingActPdf(acts[0])).slice(0, 5)).toString()).toBe('%PDF-');
      expect(await inbox(q)).toContain('Hours act B-C-2026-10: your confirmation is needed');
      expect(docs.filter((d) => d.mime === 'application/pdf').every((d) => d.content.subarray(0, 5).toString() === '%PDF-')).toBe(true);

      // the Excel opens and has the story in it: hours by type, never money
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(docs.find((d) => d.kind === 'payroll')!.content);
      const hours = wb.getWorksheet('Valandos')!;
      const rowOf = (code: string) => { let found: unknown[] = []; hours.eachRow((r) => { if (r.getCell(1).value === code) found = r.values as unknown[]; }); return found.slice(1); };
      //                         code     name          station         1×  2×  1.5× lent to   sickE sickS leave total
      // (a 12-hour shift counts 10 hours: 2 hours of unpaid break)  Jonas: Wed, and Thu sick · Eglė: Mon, Tue, Fri, Sat
      // and Thursday in his place at 2× · Paulius: Mon, Tue, Fri, Sat and Thursday lent to branch C
      expect(rowOf('B-001').slice(0, 12)).toEqual(['B-001', 'Jonas P.', 'Grill', 10, 0, 0, 0, '', 1, 0, 0, 10]);
      expect(rowOf('B-002').slice(0, 12)).toEqual(['B-002', 'Eglė S.', 'Grill', 40, 10, 0, 0, '', 0, 0, 0, 50]);
      expect(rowOf('B-004').slice(0, 12)).toEqual(['B-004', 'Paulius D.', 'Potato fryer', 40, 0, 0, 10, 'C', 0, 0, 0, 50]);
      expect(wb.getWorksheet('NP-SD2')!.getRow(2).getCell(5).value).toBe('2026-11-03');

      // a change after closing is a logged correction; the stored documents stay as they were
      await q("update shifts set rate = 2 where day = '2026-10-30' and worker_id = (select id from v_workers where code = 'B-006')");
      const corrections = await q('select what, actor from corrections');
      expect(corrections).toEqual([{ what: 'B-BU Fri 30 Oct: 1.0× → 2.0×', actor: 'Roberta' }]);

      // Roberta confirms for the restaurant that lent: the act now waits for Manager C, who is told
      expect((await q('select confirm_act($1, $2) as now', [acts[0].id, 'from']))[0].now).toBe('waiting for Manager C');
      await q('savepoint again');
      await expect(q('select confirm_act($1, $2)', [acts[0].id, 'from'])).rejects.toThrow(/confirmed the act already/);   // only once
      await q('rollback to savepoint again');
      await q('savepoint other_side');
      await expect(q('select confirm_act($1, $2)', [acts[0].id, 'to'])).rejects.toThrow(/Only the manager of that restaurant/);   // not for branch C
      await q('rollback to savepoint other_side');

      // who may read what: Manager C sees none of branch B's files, but the act about the hours his branch received
      await q("select set_config('app.user_id', $1, true)", [povilas]);
      expect((await q('select kind from documents')).map((d) => d.kind)).toEqual([]);
      const [his] = await loadActs(q);
      expect([his.number, actStatus(his), his.fromConfirmed?.by]).toEqual(['B-C-2026-10', 'waiting for Manager C', 'Roberta']);
      expect(await inbox(q)).toEqual(expect.arrayContaining(['Hours act B-C-2026-10: your confirmation is needed']));
      expect((await q('select confirm_act($1, $2) as now', [his.id, 'to']))[0].now).toBe('confirmed by both');
      const [done] = await loadActs(q, { id: his.id });
      expect([actStatus(done), done.fromConfirmed?.by, done.toConfirmed?.by]).toEqual(['confirmed by both', 'Roberta', 'Povilas']);
      expect(done.toConfirmed?.at).toBe('2026-10-31 18:00');                 // the demo clock at that moment
      // nobody changes an act directly, and it cannot be made twice
      expect(await q("update lending_acts set hours = 99 returning id").catch((e: Error) => e.message)).toMatch(/permission denied/);
    });
  });

  it('an hours act is seen only by its two restaurants and their general manager', async () => {
    await story(async (q) => {
      // branch C borrows Paulius for Thursday; Roberta closes October for branch B
      await as(q, 'c-003@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [await shiftOf(q, 'C-003', '2026-10-29')]))[0].id;
      const povilas = await as(q, 'povilas@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const paulius = (await rankCandidates(q, cover.id)).find((c) => c.code === 'B-004')!;
      await sendOffer(q, cover.id, paulius.id, { userId: povilas, role: 'manager' });
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      await approveOffer(q, (await q("select id from offers where status = 'awaiting_approval'"))[0].id, true, { userId: roberta, role: 'manager' });
      await as(q, 'b-004@demo.shiftlex.lt');
      await q('select answer_offer((select id from offers where status = $1), true)', ['pending']);
      await q("select set_config('app.user_id', $1, true)", [roberta]);
      await clock(q, 3 * 24 * 60 + 10 * 60);
      await closeMonth(q, { userId: roberta, name: 'Roberta' }, 'B', '2026-10');
      const [act] = await loadActs(q);

      // Manager A has nothing to do with it; a worker sees no acts at all, not even Paulius whose hours they are
      for (const outsider of ['jovita@demo.shiftlex.lt', 'b-004@demo.shiftlex.lt', 'egle@demo.shiftlex.lt']) {
        await as(q, outsider);
        expect(await loadActs(q), outsider).toEqual([]);
        await q('savepoint attempt');
        await expect(q('select confirm_act($1, $2)', [act.id, 'to']), outsider).rejects.toThrow('Act not found.');
        await q('rollback to savepoint attempt');
      }
      // a restaurant group that signed up by itself sees nothing of it
      await q("select set_config('app.user_id', '', true)");
      await q("select sign_up('Kavinė Testas', '', 'Ona Testė', 'owner@acts-test.example', 'four small green apples')");
      const [{ token }] = await q("select login('owner@acts-test.example', 'four small green apples') as token");
      await q("select set_config('app.user_id', $1, true)", [(await q('select user_for_session($1) as id', [token]))[0].id]);
      expect(await loadActs(q)).toEqual([]);
      // the general manager of the group sees it and may confirm in place of either manager; then she is told it is complete
      await as(q, 'lina@demo.shiftlex.lt');
      expect((await loadActs(q)).map((a) => a.number)).toEqual(['B-C-2026-10']);
      expect((await q('select confirm_act($1, $2) as now', [act.id, 'to']))[0].now).toBe('waiting for Manager B');
      expect((await q('select confirm_act($1, $2) as now', [act.id, 'from']))[0].now).toBe('confirmed by both');
      expect(await inbox(q)).toContain('Hours act B-C-2026-10: confirmed by both restaurants');
    });
  });
});

describe('Work patterns in the database', () => {
  it('branch A follows long / short weeks: every station has exactly one person every day of week 45 and 46', async () => {
    await story(async (q) => {
      await as(q, 'jovita@demo.shiftlex.lt');
      const [a] = await q("select id, break_rule, closed_on_holidays from branches where letter = 'A'");
      const workers = await q("select id, station_id, pattern_id, pattern_week from workers where branch_id = $1 and status = 'active'", [a.id]);
      const patterns = await q("select id, name, weeks, days, anchor::text as anchor from patterns where branch_id = $1", [a.id]);
      expect(patterns.map((p) => p.name)).toEqual(['Long / short week']);
      for (const monday of ['2026-11-09', '2026-11-16']) {
        const shifts = generateWeek(workers as never, patterns as never, monday, { breaks: a.break_rule, closedOnHolidays: a.closed_on_holidays });
        const perStationDay = new Map<string, number>();
        for (const x of shifts) perStationDay.set(x.station_id + x.day, (perStationDay.get(x.station_id + x.day) ?? 0) + 1);
        expect(perStationDay.size).toBe(9 * 7);
        expect([...perStationDay.values()].every((n) => n === 1)).toBe(true);
      }
      // the law check of the pattern: 12 h shifts without unpaid breaks make the long week 60 h (R2), with breaks it is legal
      expect(patternReport(patterns[0] as never, null).problems.map((v) => v.rule)).toContain('R2');
      expect(patternReport(patterns[0] as never, [{ over: 5, minutes: 60 }, { over: 10, minutes: 120 }]).problems).toEqual([]);
    });
  });

  it('branches B and C follow long / short weeks too (the 4/3 rotation is put away), and a manager cannot change another branch’s patterns', async () => {
    await story(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      expect(await q('select name, archived from patterns where branch_id is not null order by name'))   // only her own branch's
        .toEqual([{ name: '4/3 rotation · first half', archived: true }, { name: '4/3 rotation · second half', archived: true }, { name: 'Long / short week', archived: false }]);
      // one person at every station on every day, and a pair is the same pattern started in week 1 and in week 2
      const [b] = await q("select id, break_rule, closed_on_holidays from branches where letter = 'B'");
      expect([b.break_rule, b.closed_on_holidays]).toEqual([[{ over: 5, minutes: 60 }, { over: 10, minutes: 120 }], false]);
      const workers = await q("select id, station_id, pattern_id, pattern_week from workers where branch_id = $1 and status = 'active'", [b.id]);
      const patterns = await q('select id, name, weeks, days, anchor::text as anchor from patterns where branch_id = $1 and not archived', [b.id]);
      for (const monday of ['2026-10-26', '2026-11-02']) {
        const perStationDay = new Map<string, number>();
        for (const x of generateWeek(workers as never, patterns as never, monday, { breaks: b.break_rule, closedOnHolidays: b.closed_on_holidays })) {
          perStationDay.set(x.station_id + x.day, (perStationDay.get(x.station_id + x.day) ?? 0) + 1);
        }
        expect(perStationDay.size).toBe(9 * 7);
        expect([...perStationDay.values()].every((n) => n === 1)).toBe(true);
      }
      // the demonstration week is exactly what the pattern gives (a public holiday is worked here, at double pay)
      const planned = (await q("select worker_code, day from v_shifts where branch = 'B' and day between '2026-10-26' and '2026-11-01' order by worker_code, day"))
        .filter((x) => ['B-001', 'B-002'].includes(x.worker_code)).map((x) => `${x.worker_code} ${x.day}`);
      expect(planned).toEqual(['B-001 2026-10-28', 'B-001 2026-10-29', 'B-002 2026-10-26', 'B-002 2026-10-27', 'B-002 2026-10-30', 'B-002 2026-10-31', 'B-002 2026-11-01']);
      expect((await q('select count(*)::int as n from patterns where branch_id is null'))[0].n).toBe(7);   // the shared examples
      expect(await q("update patterns set name = 'x' where branch_id <> (select branch_id from profiles where user_id = app_user()) returning id")).toEqual([]);
      await expect(q("insert into patterns (branch_id, name, weeks, days, anchor) select id, 'x', 1, '[null,null,null,null,null,null,null]', '2026-11-02' from branches where letter = 'A'"))
        .rejects.toThrow(/row-level security/);
    });
  });
});

describe('Clock: the real date or demo mode', () => {
  const vilniusToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vilnius' }).format(new Date());   // 'YYYY-MM-DD'

  it('a manager switches to the real date and back; the demo clock is remembered', async () => {
    await story(async (q) => {
      await as(q, 'jovita@demo.shiftlex.lt');
      expect(await getClock(q)).toEqual({ today: '2026-10-28', demo: true, label: 'Wed 28 Oct 08:00' });
      await clock(q, 90);                                                    // the demo clock moves to 09:30
      const real = await setClockMode(q, true);
      expect(real.demo).toBe(false);
      expect(real.today).toBe(vilniusToday());                               // the database now follows the real date
      expect((await q('select app_today()::text as d'))[0].d).toBe(real.today);
      expect((await setClockMode(q, true)).demo).toBe(false);                // pressing twice changes nothing
      expect(await setClockMode(q, false)).toEqual({ today: '2026-10-28', demo: true, label: 'Wed 28 Oct 09:30' });
    });
  });

  it('a worker cannot switch the clock, and on the real date a past shift cannot be reported sick', async () => {
    await story(async (q) => {
      await as(q, 'egle@demo.shiftlex.lt');
      expect((await setClockMode(q, true)).demo).toBe(true);                 // row-level security: nothing changed
      await as(q, 'roberta@demo.shiftlex.lt');
      await setClockMode(q, true);
      await as(q, 'b-001@demo.shiftlex.lt');                                 // Jonas: his 29 Oct shift is now in the past
      await expect(q('select report_sick($1)', [await shiftOf(q, 'B-001', '2026-10-29')])).rejects.toThrow(/in the past/);
    });
  });
});

describe('Publishing a week built by hand', () => {
  it('a week with shifts that was never generated can be published; an empty week cannot', async () => {
    await story(async (q) => {
      const jovita = await as(q, 'jovita@demo.shiftlex.lt');
      const [a] = await q("select id from branches where letter = 'A'");
      const monday = '2027-06-07';
      expect(await publishWeek(q, jovita, a.id, monday)).toMatch(/no shifts yet/);
      const [w] = await q("select id, station_id from v_workers where code = 'A-001'");
      await q("insert into shifts (station_id, worker_id, day, start_time, end_time, rate) values ($1, $2, $3, '10:00', '18:00', 1)", [w.station_id, w.id, monday]);
      expect(await publishWeek(q, jovita, a.id, monday)).toMatch(/sent to workers, at least 7 days before it starts/);
      expect(await q('select published_by from schedule_weeks where branch_id = $1 and week_start = $2', [a.id, monday])).toEqual([{ published_by: jovita }]);
      expect(await publishWeek(q, jovita, a.id, monday)).toBe('This week was already sent to workers.');
    });
  });
});

describe('Escalation on the real date (the server timer)', () => {
  it('demo mode: the timer leaves everything alone; real date: the reminder and the automatic offer fire by themselves', async () => {
    await story(async (q) => {
      await asSystem(q);
      expect(await escalateIfReal(q)).toBeNull();                            // demo mode: the clock buttons run the job, not the timer

      await as(q, 'roberta@demo.shiftlex.lt');
      const { today } = await setClockMode(q, true);                         // from here on: the real date
      const day = addDays(today, 9);
      const [jonas] = await q("select id, station_id from v_workers where code = 'B-001'");
      const [shift] = await q(`insert into shifts (station_id, worker_id, day, start_time, end_time, rate) values ($1, $2, $3, '10:00', '22:00', 1)
                               on conflict (station_id, day, worker_id) do update set kind = 'planned' returning id`, [jonas.station_id, jonas.id, day]);
      await as(q, 'b-001@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [shift.id]))[0].id;

      await asSystem(q);
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const label = `B-GR ${dayLabel(day)}`;
      expect(await escalateIfReal(q)).not.toContain(`reminder for ${label}`); // just reported: nothing is due yet
      await q("update covers set opened_at = opened_at - interval '31 minutes' where id = $1", [cover.id]);
      expect(await escalateIfReal(q)).toContain(`reminder for ${label}`);     // 30 min without anybody asked → reminder
      expect(await escalateIfReal(q)).not.toContain(`reminder for ${label}`); // …once only
      await q("update covers set opened_at = opened_at - interval '30 minutes' where id = $1", [cover.id]);
      await escalateIfReal(q);                                               // 1 h → the system offers the shift itself
      const events = (await q('select what from cover_events where cover_id = $1 and automatic order by id', [cover.id])).map((e) => e.what);
      expect(events).toContain('Reminder SMS to the manager (30 min, nobody asked yet).');
      expect(events).toContain('Manager did not act within 1 h — the system offers to candidate 1.');
      expect((await q('select count(*)::int as n from offers where cover_id = $1', [cover.id]))[0].n).toBe(1);
    });
  });
});

describe('Archiving a worker with a last working day', () => {
  it('later shifts are removed, earlier ones stay, Sodra gets a 2-SD deadline — and Undo puts it all back', async () => {
    await story(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');                                   // Wed 28 Oct; Laima (B-003) works Wed and Thu this week
      const [laima] = await q("select id, branch_id from v_workers where code = 'B-003'");
      const days = async () => (await q("select day from v_shifts where worker_id = $1 and day >= '2026-10-26' order by day", [laima.id])).map((s) => s.day);
      const before = await days();
      expect(before).toContain('2026-10-29');

      expect((await archiveWorker(q, laima.id, '2026-10-27')).msg).toMatch(/cannot be before today/);   // the past is not rewritten
      const done = await archiveWorker(q, laima.id, '2026-10-28');
      expect(done.ok).toBe(true);
      expect(done.msg).toMatch(/^Laima V\. \(B-003\) archived · last day Wed 28 Oct 2026 · \d+ later shifts? removed\.$/);
      expect(await days()).toEqual(before.filter((d) => d <= '2026-10-28'));  // today's shift stays, Thursday's is gone
      expect(await q('select status, last_day::text as last_day from workers where id = $1', [laima.id])).toEqual([{ status: 'archived', last_day: '2026-10-28' }]);
      const [notice] = await q("select due::text as due, about, done_at from deadlines where worker_id = $1 and kind = '2-SD'", [laima.id]);
      expect(notice.due).toBe('2026-10-29');                                  // the next working day
      expect(notice.about).toBe('Tell Sodra the job has ended (2-SD notice) for Laima V. (B-003), last working day Wed 28 Oct 2026');
      expect((await archiveWorker(q, laima.id, '2026-10-28')).msg).toBe('Laima V. is already archived.');

      // generating a week: someone who is leaving still gets shifts up to the last day, nobody after it
      await q("update workers set last_day = '2026-11-04' where id = $1", [laima.id]);
      const leaving = await workersForWeek(q, laima.branch_id, '2026-11-02');
      expect(leaving.workers.some((w) => w.id === laima.id)).toBe(true);
      expect([leaving.stillWorks({ worker_id: laima.id, day: '2026-11-04' }), leaving.stillWorks({ worker_id: laima.id, day: '2026-11-05' })]).toEqual([true, false]);
      expect((await workersForWeek(q, laima.branch_id, '2026-11-09')).workers.some((w) => w.id === laima.id)).toBe(false);

      const undone = await unarchiveWorker(q, laima.id);
      expect(undone.msg).toMatch(/^Laima V\. \(B-003\) is back on the team\. \d+ shifts? (was|were) put back\.$/);
      expect(await days()).toEqual(before);                                    // exactly as before
      expect(await q('select status, last_day from workers where id = $1', [laima.id])).toEqual([{ status: 'active', last_day: null }]);
      expect((await q("select done_at is not null as done from deadlines where worker_id = $1 and kind = '2-SD'", [laima.id]))[0].done).toBe(true);
    });
  });

  it('a manager cannot archive another branch’s worker, and a worker cannot archive anybody', async () => {
    await story(async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      const [{ id }] = await q("select id from v_workers where code = 'B-003'");
      await as(q, 'povilas@demo.shiftlex.lt');                                  // Manager C
      expect((await archiveWorker(q, id, '2026-10-28')).ok).toBe(false);
      await as(q, 'egle@demo.shiftlex.lt');                                   // a worker of branch B
      expect((await archiveWorker(q, id, '2026-10-28')).ok).toBe(false);
      await as(q, 'roberta@demo.shiftlex.lt');
      expect((await q('select status from workers where id = $1', [id]))[0].status).toBe('active');
    });
  });

  it('test phone numbers look real: +3706000NNNN', async () => {
    await story(async (q) => {
      await as(q, 'lina@demo.shiftlex.lt');
      expect((await q("select phone from v_workers where code in ('A-001', 'B-012', 'C-003') order by code")).map((w) => w.phone))
        .toEqual(['+37060001001', '+37060002012', '+37060003003']);
    });
  });
});

describe('Busy days in the database', () => {
  it('Friday to Sunday get one set of numbers; “copy from last busy day” gives them back; back to normal keeps the rows', async () => {
    await story(async (q) => {
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');                      // Wed 28 Oct, Manager B
      const [b] = await q("select id from branches where letter = 'B'");
      const stations = await q<{ id: string; code: string; name: string; headcount: number }>('select id, code, name, headcount from stations where branch_id = $1 order by sort', [b.id]);
      const grill = stations.find((s) => s.code === 'GR')!, bar = stations.find((s) => s.code === 'BA')!;
      const numbers = { [grill.id]: '2', [bar.id]: '3' };                     // as typed in the form; the other stations stay normal

      expect((await saveBusyDays(q, roberta, b.id, '2026-10-27', '2026-10-27', numbers, '')).msg).toBe('A busy day cannot be in the past.');
      expect((await saveBusyDays(q, roberta, b.id, '2026-11-06', '2026-11-08', {}, '')).msg).toMatch(/normal numbers for every station/);
      expect((await saveBusyDays(q, roberta, b.id, '2026-11-06', '2026-11-08', { [grill.id]: '0' }, '')).msg).toMatch(/People needed at Grill/);

      const saved = await saveBusyDays(q, roberta, b.id, '2026-11-06', '2026-11-08', numbers, ' Company party, 60 guests ');
      expect(saved).toEqual({ ok: true, msg: 'Busy days saved: Fri 6 – Sun 8 · Grill 2, Bar 3. The schedule now shows where more people are needed.' });
      const week = await busyDays(q, b.id, '2026-11-02', '2026-11-08');
      expect(week.map((d) => [d.day, d.note])).toEqual([['2026-11-06', 'Company party, 60 guests'], ['2026-11-07', 'Company party, 60 guests'], ['2026-11-08', 'Company party, 60 guests']]);
      expect(['2026-11-05', '2026-11-06', '2026-11-08'].map((d) => [need(grill, d, week), need(bar, d, week)])).toEqual([[1, 1], [2, 3], [2, 3]]);   // Thursday is a normal day

      // the next busy weekend: the form is filled in from the last one
      const last = await lastBusyDay(q, b.id, '2026-11-13');
      expect([last!.day, last!.note, last!.needs[grill.id], last!.needs[bar.id]]).toEqual(['2026-11-08', 'Company party, 60 guests', 2, 3]);
      expect(await lastBusyDay(q, (await q("select id from branches where letter = 'B'"))[0].id, '2026-11-06')).toMatchObject({ day: '2026-11-08' });   // none before: the latest saved

      // saving a day again changes it (one row per day), and taking it back keeps the row
      await saveBusyDays(q, roberta, b.id, '2026-11-08', '2026-11-08', { [grill.id]: '3' }, 'Sunday brunch');
      expect((await busyDays(q, b.id, '2026-11-08', '2026-11-08'))[0]).toMatchObject({ note: 'Sunday brunch', needs: { [grill.id]: 3, [bar.id]: 1 } });
      expect((await removeBusyDays(q, b.id, '2026-11-06', '2026-11-08')).msg).toBe('Fri 6 – Sun 8: back to the normal number of people.');
      expect(await busyDays(q, b.id, '2026-11-02', '2026-11-08')).toEqual([]);
      expect((await q('select count(*)::int as n from busy_days where branch_id = $1 and cancelled', [b.id]))[0].n).toBe(3);

      // another branch's manager neither sees nor sets branch B's busy days; a worker sees none
      await saveBusyDays(q, roberta, b.id, '2026-11-06', '2026-11-06', numbers, 'x');
      const povilas = await as(q, 'povilas@demo.shiftlex.lt');
      expect(await busyDays(q, b.id, '2026-11-02', '2026-11-08')).toEqual([]);
      expect(await saveBusyDays(q, povilas, b.id, '2026-11-07', '2026-11-07', numbers, 'x').then((r) => r.ok, () => false)).toBe(false);   // refused by the database
    });
  });

  it('every Monday each branch manager gets one Inbox message with a link to next week’s schedule — once, and on no other day', async () => {
    await story(async (q) => {
      await asSystem(q);
      expect(await mondayReminder(q)).toEqual([]);                            // Wed 28 Oct: not a Monday
      await clock(q, 5 * 1440);                                               // → Mon 2 Nov 08:00
      const managers = (await q("select count(*)::int as n from profiles where role = 'manager'"))[0].n;
      expect(await mondayReminder(q)).toEqual([`busy-weekend reminder to ${managers} managers`]);
      expect(await mondayReminder(q)).toEqual([]);                            // the same Monday: only once

      await as(q, 'roberta@demo.shiftlex.lt');
      // (only this Monday's: a real reminder from an earlier Monday may already be in the Inbox)
      const mine = await q("select title, body, link from notifications where channel = 'inbox' and to_user = app_user() and title = $1 and link like '%week=2026-11-09%'", [BUSY_REMINDER_TITLE]);
      expect(mine).toEqual([{ title: 'Busy weekend coming? Set it now, so you can send the schedule to workers 7 days ahead',
        body: 'Next weekend is Fri 13 – Sun 15. If you expect more guests, mark those days as busy and say how many people each station needs. Week 46 starts on Mon 9: send it to workers today to give them 7 days’ notice.',
        link: '/schedule?branch=B&week=2026-11-09&busy=2026-11-13_2026-11-15' }]);
      await as(q, 'lina@demo.shiftlex.lt');                                   // the general manager is not asked
      expect(await q("select 1 from notifications where to_user = app_user() and title = $1", [BUSY_REMINDER_TITLE])).toEqual([]);

      await asSystem(q);
      await clock(q, 1440);                                                   // Tuesday
      expect(await mondayReminder(q)).toEqual([]);
      await clock(q, 6 * 1440);                                               // the next Monday: again
      expect(await mondayReminder(q)).toHaveLength(1);
    });
  });
});

describe('Leave early / come late', () => {
  const grillRows = (q: Q, day: string) => q<{ start_time: string; end_time: string; worker_id: string | null }>(
    `select sh.start_time::text as start_time, sh.end_time::text as end_time, sh.worker_id from shifts sh join stations st on st.id = sh.station_id
     join branches b on b.id = st.branch_id where b.letter = 'B' and st.code = 'GR' and sh.day = $1 and sh.kind not in ('cancelled', 'sick', 'leave')`, [day]);
  const whole = { start: '10:00', end: '22:00' };

  it('Eglė asks to leave at 17:00 on Friday → Roberta approves → the grill partner takes over at double pay → the timesheet is already right', async () => {
    await story(async (q) => {
      // Wed 28 Oct — Eglė, on her phone: leave at 17:00 on Friday 30 Oct, don't pay the missing hours
      await as(q, 'egle@demo.shiftlex.lt');
      const friday = await shiftOf(q, 'B-002', '2026-10-30');
      expect((await q('select request_leave($1, $2, $3::time, $4) as manager', [friday, 'leave', '17:00', 'unpaid']))[0].manager).toBe('Roberta');

      // Roberta: an Inbox message and a card with a suggestion for the last 5 hours of the evening
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const actor = { userId: roberta, role: 'manager' as const };
      expect(await inbox(q)).toContain('Eglė wants to leave at 17:00 on Fri 30 Oct');
      const [b] = await q("select id, break_rule from branches where letter = 'B'");
      const [card] = await waitingCards(q, b as never, '2026-10-28');
      expect(card.request).toMatchObject({ worker_name: 'Eglė', mode: 'leave', missing: 'unpaid' });
      expect(card.split).toMatchObject({ keep: { start: '10:00', end: '17:00' }, rest: { start: '17:00', end: '22:00' }, before: 10, after: 6, missing: 4 });   // hours after the unpaid breaks: 12 − 2 and 7 − 1
      expect(card.rate).toBe(2);                                             // week 44 was sent to workers long ago and Friday is 2 days away
      expect(card.chosen).toMatchObject({ code: 'B-001', tier: 1 });         // Jonas works at the grill too and is off on Friday
      expect(card.canRunShort).toBe(false);                                  // the grill has one person: nobody else is there in the evening
      expect((await approveLeave(q, actor, card.request.id, null)).msg).toMatch(/cannot run with one person less/);

      expect(await approveLeave(q, actor, card.request.id, card.chosen!.id)).toEqual({ ok: true, msg: 'Done. Eglė leaves at 17:00, Jonas takes over. Both have been told.' });
      expect(await waitingCards(q, b as never, '2026-10-28')).toEqual([]);
      // two rows on the grill on Friday whose times do not overlap; until Jonas answers, 17–22 has nobody yet
      expect((await grillRows(q, '2026-10-30')).map((r) => `${r.start_time.slice(0, 5)}–${r.end_time.slice(0, 5)}`).sort()).toEqual(['10:00–17:00', '17:00–22:00']);
      expect(uncovered(await grillRows(q, '2026-10-30'), whole)).toEqual([{ start: '17:00', end: '22:00', have: 0 }]);

      // Jonas, on his phone: an offer for those hours, naming Eglė, at double pay — he accepts
      await as(q, 'b-001@demo.shiftlex.lt');
      const [offer] = await q("select id, takeover_of, rate::float as rate, start_time::text as start_time, end_time::text as end_time from offers where worker_id = my_worker() and status = 'pending'");
      expect(offer).toMatchObject({ takeover_of: 'Eglė', rate: 2, start_time: '17:00:00', end_time: '22:00:00' });
      expect((await q('select answer_offer($1, true) as r', [offer.id]))[0].r).toBe('accepted');
      expect(await q("select kind, rate::float as rate, start_time::text as start_time from v_shifts where worker_id = my_worker() and day = '2026-10-30'")).toEqual([{ kind: 'cover', rate: 2, start_time: '17:00:00' }]);
      expect((await q(`select ${LEAVE_COLUMNS} from leave_requests where taker_id = my_worker()`))[0]).toMatchObject({ worker_name: 'Eglė', taker_name: 'Jonas', pay_rate: 2 });

      // Eglė was told twice (yes; who takes over) and her Friday is 10:00–17:00
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toEqual(expect.arrayContaining(['Yes — you can leave at 17:00 on Fri 30 Oct', 'Jonas takes over at 17:00 on Fri 30 Oct']));
      expect(await q("select start_time::text as s, end_time::text as e from v_shifts where worker_id = my_worker() and day = '2026-10-30'")).toEqual([{ s: '10:00:00', e: '17:00:00' }]);

      // the station is never empty, and month end needs nothing from anyone
      await as(q, 'roberta@demo.shiftlex.lt');
      expect(uncovered(await grillRows(q, '2026-10-30'), whole)).toEqual([]);
      const month = (await loadMonth(q, 'B', '2026-10'))!;
      const line = (code: string) => month.rows.find((r) => r.worker.code === code)!;
      expect(line('B-002')).toMatchObject({ normal: 36, unpaid: 4, holiday: 0, owed: 0 });   // Mon, Tue, Sat 10 h each + Fri 6 h, and 4 h shown as unpaid
      expect(line('B-001')).toMatchObject({ normal: 20, double: 5 });                         // Wed, Thu, plus the 5 h at 2×
    });
  });

  it('“I’ll work them another day”: both get the reminder and the manager adds the extra shift from it; a no carries the comment', async () => {
    await story(async (q) => {
      // Paulius (fryer, B-004) can only start at 13:00 on Saturday 31 Oct and will work the missing hours another day.
      // He comes 3 hours later, but the shorter shift also has a shorter unpaid break (1 h, not 2): 10 paid hours become 8.
      await as(q, 'b-004@demo.shiftlex.lt');
      await q('select request_leave($1, $2, $3::time, $4)', [await shiftOf(q, 'B-004', '2026-10-31'), 'late', '13:00', 'makeup']);
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const actor = { userId: roberta, role: 'manager' as const };
      const [b] = await q("select id, break_rule from branches where letter = 'B'");
      const [card] = await waitingCards(q, b as never, '2026-10-28');
      expect(card.split).toMatchObject({ keep: { start: '13:00', end: '22:00' }, rest: { start: '10:00', end: '13:00' }, before: 10, after: 8, missing: 2 });
      expect(card.chosen).toMatchObject({ code: 'B-003' });                  // Laima, the other fryer, is off on Saturday
      expect((await approveLeave(q, actor, card.request.id, card.chosen!.id)).msg).toBe('Done. Paulius starts at 13:00, Laima covers until then. Both have been told.');

      const owes = 'Paulius still owes 2 hours this month — pick a day.';
      const [mine] = await q("select link from notifications where to_user = app_user() and title = $1", [owes]);
      expect(mine.link).toBe(`/schedule?branch=B&week=2026-10-26&owes=${card.request.id}`);
      expect((await loadMonth(q, 'B', '2026-10'))!.rows.find((r) => r.worker.code === 'B-004')).toMatchObject({ owed: 2 });

      // from the reminder: Thursday 29 Oct at 10:00 — two hours, checked against the law like any shift
      expect((await addMakeup(q, card.request.id, '2026-11-03', '10:00')).msg).toMatch(/same month/);
      expect((await addMakeup(q, card.request.id, '2026-10-30', '10:00')).msg).toMatch(/already has something on Fri 30/);
      expect(await addMakeup(q, card.request.id, '2026-10-29', '10:00')).toEqual({ ok: true, msg: 'Paulius works the 2 hours back on Thu 29, 10:00–12:00. It follows all rules.' });
      expect((await loadMonth(q, 'B', '2026-10'))!.rows.find((r) => r.worker.code === 'B-004')).toMatchObject({ owed: 0 });
      expect((await addMakeup(q, card.request.id, '2026-10-29', '14:00')).ok).toBe(false);          // only once

      await as(q, 'b-004@demo.shiftlex.lt');
      expect(await inbox(q)).toEqual(expect.arrayContaining(['Yes — you can start at 13:00 on Sat 31 Oct', owes, 'Extra shift on Thu 29 Oct, 10:00–12:00']));

      // Eglė asks for Sunday; Roberta says no with a comment
      await as(q, 'egle@demo.shiftlex.lt');
      await q('select request_leave($1, $2, $3::time, $4)', [await shiftOf(q, 'B-002', '2026-11-01'), 'leave', '18:00', 'holiday']);
      await as(q, 'roberta@demo.shiftlex.lt');
      const [sunday] = await waitingCards(q, b as never, '2026-10-28');
      expect(await refuseLeave(q, actor, sunday.request.id, 'We are full that evening')).toEqual({ ok: true, msg: 'Eglė has been told: no.' });
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('No — please work your whole shift on Sun 1 Nov');
      expect(await q("select status, comment from leave_requests where worker_id = my_worker()")).toEqual([{ status: 'refused', comment: 'We are full that evening' }]);
      // only your own shift: Eglė cannot ask for Jonas's (asked last: a refusal by the database ends the transaction)
      await as(q, 'roberta@demo.shiftlex.lt');
      const jonasMonday = await shiftOf(q, 'B-001', '2026-10-29');
      await as(q, 'egle@demo.shiftlex.lt');
      await expect(q('select request_leave($1, $2, $3::time, $4)', [jonasMonday, 'leave', '17:00', 'unpaid'])).rejects.toThrow(/not your shift/);
    });
  });

  it('“Approve — nobody takes over” is possible only when someone else is at the station for those hours', async () => {
    await story(async (q) => {
      // Saturday 31 Oct is busy: Roberta also puts Jonas on the grill, 10:00–22:00
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const actor = { userId: roberta, role: 'manager' as const };
      const [jonas] = await q("select id, station_id from v_workers where code = 'B-001'");
      await q("insert into shifts (station_id, worker_id, day, start_time, end_time, rate) values ($1, $2, '2026-10-31', '10:00', '22:00', 1)", [jonas.station_id, jonas.id]);

      await as(q, 'egle@demo.shiftlex.lt');
      await q('select request_leave($1, $2, $3::time, $4)', [await shiftOf(q, 'B-002', '2026-10-31'), 'leave', '17:00', 'holiday']);
      await as(q, 'roberta@demo.shiftlex.lt');
      const [b] = await q("select id, break_rule from branches where letter = 'B'");
      const [card] = await waitingCards(q, b as never, '2026-10-28');
      expect(card.canRunShort).toBe(true);                                    // Jonas is at the grill all evening
      expect(await approveLeave(q, actor, card.request.id, null)).toEqual({ ok: true, msg: 'Done. Eglė leaves at 17:00, nobody takes over. Eglė has been told.' });
      expect((await q(`select ${LEAVE_COLUMNS} from leave_requests where id = $1`, [card.request.id]))[0])
        .toMatchObject({ status: 'approved', takeover: 'none', takeover_shift_id: null, missing_hours: 4 });   // 10 paid hours become 6 (7 hours with 1 hour of break)
      // no extra row was made, and the grill is never without anybody: two people until 17:00, one after
      const rows = await grillRows(q, '2026-10-31');
      expect(rows).toHaveLength(2);
      expect(uncovered(rows, whole)).toEqual([]);
      expect((await loadMonth(q, 'B', '2026-10'))!.rows.find((r) => r.worker.code === 'B-002')).toMatchObject({ holiday: 4, unpaid: 0, owed: 0 });
    });
  });
});


describe('the replacement panel sees a question to another restaurant’s worker', () => {
  it('Povilas asks for Paulius (branch B): the panel names him and waits; a second question is refused until then', async () => {
    await story(async (q) => {
      await as(q, 'c-003@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [await shiftOf(q, 'C-003', '2026-10-29')]))[0].id;
      const povilas = await as(q, 'povilas@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const ranked = await rankCandidates(q, cover.id);
      const paulius = ranked.find((c) => c.code === 'B-004')!;
      expect(await sendOffer(q, cover.id, paulius.id, { userId: povilas, role: 'manager' })).toBe('Manager B has been asked to approve lending Paulius D. (B-004).');
      // the panel's list of questions: Paulius is named although Povilas cannot open branch B's staff list
      expect((await coverOffers(q, cover.id)).map((o) => [o.full_name, o.branch, o.status])).toEqual([['Paulius D.', 'B', 'awaiting_approval']]);
      // one question at a time: nobody else can be asked until Manager B has answered
      const other = ranked.find((c) => c.id !== paulius.id && !c.away && c.problems.length === 0)!;
      expect(other).toBeTruthy();
      expect(await sendOffer(q, cover.id, other.id, { userId: povilas, role: 'manager' })).toBe('An offer is already waiting for an answer — one offer at a time.');
      // Roberta says yes: the question becomes an offer to Paulius, still named in Povilas's panel
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      await approveOffer(q, (await q("select id from offers where status = 'awaiting_approval'"))[0].id, true, { userId: roberta, role: 'manager' });
      await q("select set_config('app.user_id', $1, true)", [povilas]);
      expect((await coverOffers(q, cover.id)).map((o) => [o.full_name, o.status])).toEqual([['Paulius D.', 'pending']]);
    });
  });
});

// Found by the evaluation (29 Nov 2026): the Sodra deadlines counted every Monday to Friday as a working day, so a sick day
// on Thu 29 Oct 2026 gave NP-SD2 on Thu 5 Nov although Mon 2 Nov is a public holiday. The rule check of R12 already
// left the holidays out; now the database does too, with the same list of holidays as src/lib/dates.ts.
describe('Sodra deadlines in working days', () => {
  it('leave out weekends and every public holiday, the same days as the rules engine', async () => {
    await asUser(null, async (q) => {
      const add = async (day: string, n: number) => (await q('select add_working_days($1::date, $2)::text as d', [day, n]))[0].d;
      expect(await add('2026-10-29', 5)).toBe('2026-11-06');   // Fri 30, (Mon 2 Nov All Souls’ Day), Tue 3, Wed 4, Thu 5, Fri 6
      expect(await add('2026-10-28', 1)).toBe('2026-10-29');   // an ordinary next working day
      expect(await add('2026-12-23', 1)).toBe('2026-12-28');   // Christmas Eve, Christmas Day and the second day are not working days
      // every holiday that falls on a weekday is skipped, so the database and src/lib/dates.ts know the same holidays
      for (const h of [...HOLIDAYS].filter((d) => isoDow(d) <= 5)) expect(await add(addDays(h, -1), 1), h).not.toBe(h);
    });
  });
});

// Found while the thesis was checked (9 Dec 2026): Sodra's instruction for the NP-SD2 notice (point 57) does not count
// five working days. The notice goes in after the sick leave ends, no later than the 15th or the last day of the month;
// a deadline on a weekend or a public holiday moves to the next working day.
describe('NP-SD2 deadline as Sodra sets it', () => {
  it('is the first 15th or last day of a month after the sick day, moved to a working day', async () => {
    await asUser(null, async (q) => {
      const due = async (day: string) => (await q('select np_sd2_due($1::date)::text as d', [day]))[0].d;
      expect(await due('2026-10-29')).toBe('2026-11-03');   // Sat 31 Oct; Sun 1 Nov and Mon 2 Nov are holidays
      expect(await due('2026-10-31')).toBe('2026-11-16');   // the notice goes in after the sick day: 15 Nov is a Sunday
      expect(await due('2026-11-14')).toBe('2026-11-16');
      expect(await due('2026-11-15')).toBe('2026-11-30');   // sick on the 15th itself: the last day of the month
      expect(await due('2026-12-14')).toBe('2026-12-15');
      expect(await due('2026-12-20')).toBe('2026-12-31');
      expect(await due('2026-12-31')).toBe('2027-01-15');
      expect(await due('2027-02-16')).toBe('2027-03-01');   // 28 Feb 2027 is a Sunday
      // for every day of 2026 and 2027: after the sick day, never on a weekend or a holiday, and at most 20 days later
      // (sick on the 15th: the month end, 15 or 16 days on, plus a weekend and the holidays right after it)
      const all = await q("select d::date::text as day, np_sd2_due(d::date)::text as due from generate_series('2026-01-01'::date, '2027-12-15'::date, '1 day') d");
      expect(all.length).toBe(714);
      for (const { day, due: d } of all) {
        expect(d > day, day).toBe(true);
        expect(isoDow(d) <= 5 && !HOLIDAYS.has(d), day).toBe(true);
        expect(d <= addDays(day, 20), day).toBe(true);
      }
    });
  });
});
