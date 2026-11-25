// Worker requests (25 Nov 2026): unpaid days off, swapping a shift, days I can't work, a work certificate and changes
// of personal data — and who may see and answer each. Every scene runs as the real demo users on Wed 28 Oct 2026,
// inside one transaction that is undone at the end.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { TEXTS, requestError } from './worker-texts';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { SYSTEM_USER, rankCandidates, sendOffer } = await import('./cover');
const { DEMO_START } = await import('./clock');
const { sendHoliday } = await import('./holiday');
const { availability, certificateFor, checkSwapWith, dataCards, daysCards, loadMyRequests, swapCards } = await import('./requests');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

async function as(q: Q, email: string) {
  const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
  const [{ id }] = await q('select user_for_session($1) as id', [token]);
  await q("select set_config('app.user_id', $1, true)", [id]);
  return id as string;
}
const asSystem = (q: Q) => q("select set_config('app.user_id', $1, true)", [SYSTEM_USER]);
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
const shiftOn = async (q: Q, code: string, day: string) => (await q("select id from v_shifts where worker_code = $1 and day = $2 and kind = 'planned'", [code, day]))[0]?.id as string;
const inbox = async (q: Q) => (await q("select title from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker()) order by id")).map((n) => n.title as string);
const whoWorks = async (q: Q, shiftId: string) => (await q('select worker_code from v_shifts where id = $1', [shiftId]))[0]?.worker_code;

describe('holiday: paid or an unpaid day off', () => {
  it('unpaid days off do not use the holiday days, even when none are left; approved, the shifts are taken out', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      await q('update workers set leave_days = 0 where id = $1', [egle]);   // no paid days left at all
      await as(q, 'egle@demo.shiftlex.lt');
      await refused(q, () => sendHoliday(q, egle, '2026-10-30', '2026-10-31', true), 'holiday:left:2:0');
      expect(await sendHoliday(q, egle, '2026-10-30', '2026-10-31', false)).toBe('Roberta');
      const [mine] = (await loadMyRequests(q, egle, '2026-10-28')).days.length === 0 ? await q('select paid, days, status from holiday_requests') : [];
      expect(mine).toEqual({ paid: false, days: 2, status: 'waiting' });
      const [file] = await q("select filename from worker_files where kind = 'holiday_request'");
      expect(file.filename).toBe('prasymas-nemokamos-B-002-2026-10-30.pdf');

      await as(q, 'roberta@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Unpaid days off: Eglė S. (B-002) · 30 Oct – 31 Oct');
      const [req] = await q('select id from holiday_requests');
      expect((await q('select answer_holiday($1, true, null) as r', [req.id]))[0].r).toContain('unpaid days off 30.10–31.10 are approved: 2 shifts taken out');
      expect(await q("select 1 from v_shifts where worker_id = $1 and day between '2026-10-30' and '2026-10-31'", [egle])).toEqual([]);
      expect((await q('select holiday_left($1, 2026)::float as left', [egle]))[0].left).toBe(0);   // unchanged
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Unpaid days off approved · 30.10–31.10');
    });
  });
});

describe('swap a shift with a colleague', () => {
  it('Eglė asks Jonas → Jonas says yes → the rules are checked → Roberta approves → the shifts change hands', async () => {
    await scene(async (q) => {
      await as(q, 'egle@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      const fri = await shiftOn(q, 'B-002', '2026-10-30');
      const r0 = await loadMyRequests(q, egle, '2026-10-28');
      const thu = r0.options.find((o) => o.o_name === 'Jonas P.' && o.o_day === '2026-10-29')!.o_shift;
      expect(r0.options.every((o) => o.o_name === 'Jonas P.')).toBe(true);   // only colleagues of her station; days and times only
      expect(Object.keys(r0.options[0]).sort()).toEqual(['o_colleague', 'o_day', 'o_end', 'o_name', 'o_shift', 'o_start', 'o_station']);
      expect((await q('select request_swap($1, $2) as c', [fri, thu]))[0].c).toBe('Jonas P.');
      await refused(q, () => q('select request_swap($1, $2)', [fri, thu]), 'swap:open');
      await refused(q, () => q('select request_swap($1, $2)', [thu, fri]), 'swap:mine');    // not her shift

      // nobody else sees it: a colleague of another station, the manager of another restaurant
      await as(q, 'b-003@demo.shiftlex.lt');
      expect(await q('select 1 from swap_requests')).toEqual([]);
      await as(q, 'povilas@demo.shiftlex.lt');
      expect(await q('select 1 from swap_requests')).toEqual([]);

      await as(q, 'b-001@demo.shiftlex.lt');
      const jonas = await idOf(q, 'B-001');
      expect(await inbox(q)).toContain('Eglė S. asks to swap a shift with you');
      const [incoming] = (await loadMyRequests(q, jonas, '2026-10-28')).incoming;
      expect(incoming).toMatchObject({ worker_name: 'Eglė S.', my_day: '2026-10-30', their_day: '2026-10-29', status: 'asked' });
      await refused(q, () => q('select swap_checked($1, null)', [incoming.id]), 'Not allowed');   // only the system checks
      expect((await q('select answer_swap_colleague($1, true) as r', [incoming.id]))[0].r).toBe('checking');
      await asSystem(q);
      expect(await checkSwapWith(q, incoming.id)).toBe('waiting');

      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Swap: Eglė S. ↔ Jonas P. · Fri 30 Oct / Thu 29 Oct');
      const [branch] = await q("select id from branches where letter = 'B'");
      const [cardB] = await swapCards(q, branch.id);
      expect(cardB.problemNow).toBeNull();
      await refused(q, () => q('select answer_swap($1, false, $2)', [incoming.id, ' ']), 'Please write the reason');
      expect((await q('select answer_swap($1, true, null) as r', [incoming.id]))[0].r).toBe('Swap approved: Eglė S. now works Thu 29 Oct, Jonas P. works Fri 30 Oct.');
      expect([await whoWorks(q, fri), await whoWorks(q, thu)]).toEqual(['B-001', 'B-002']);
      expect((await q('select changed_by from v_shifts where id = $1', [thu]))[0].changed_by).toBe('Roberta');   // the week was sent: the label shows
      expect(roberta).toBeTruthy();
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toEqual(expect.arrayContaining(['Jonas P. agreed to swap. Now your manager decides.', 'Swap approved: you now work Thu 29 Oct']));
      await as(q, 'b-001@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Swap approved: you now work Fri 30 Oct');
    });
  });

  it('a swap that breaks a work-time rule stops after the colleague’s yes, and both are told why', async () => {
    await scene(async (q) => {
      // Jonas already has another shift on Fri 30 (Roberta added it at the potato fryer)
      await as(q, 'roberta@demo.shiftlex.lt');
      const [fr] = await q("select id from stations where code = 'FR' and branch_id = (select id from branches where letter = 'B')");
      await q("insert into shifts (station_id, worker_id, day) values ($1, $2, '2026-10-30')", [fr.id, await idOf(q, 'B-001')]);
      await as(q, 'egle@demo.shiftlex.lt');
      await q('select request_swap($1, $2)', [await shiftOn(q, 'B-002', '2026-10-30'), (await q("select o_shift from swap_options() where o_day = '2026-10-29'"))[0].o_shift]);
      await as(q, 'b-001@demo.shiftlex.lt');
      const [x] = await q("select id from swap_requests where status = 'asked'");
      await q('select answer_swap_colleague($1, true)', [x.id]);
      await asSystem(q);
      expect(await checkSwapWith(q, x.id)).toBe('broken');
      const [after] = await q('select status, problem from swap_requests where id = $1', [x.id]);
      expect(after.status).toBe('broken');
      expect(after.problem).toMatch(/^Jonas P\.: /);
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Swap not possible: it would break a work-time rule');
    });
  });

  it('a no from the colleague ends it; the asker is told', async () => {
    await scene(async (q) => {
      await as(q, 'egle@demo.shiftlex.lt');
      await q('select request_swap($1, $2)', [await shiftOn(q, 'B-002', '2026-10-30'), (await q("select o_shift from swap_options() where o_day = '2026-10-29'"))[0].o_shift]);
      await as(q, 'b-001@demo.shiftlex.lt');
      const [x] = await q('select id from swap_requests');
      expect((await q('select answer_swap_colleague($1, false) as r', [x.id]))[0].r).toBe('declined');
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Jonas P. said no to the swap');
    });
  });
});

describe('days I can’t work', () => {
  it('shown to the manager while planning; once approved, nobody offers a shift on those days', async () => {
    await scene(async (q) => {
      await as(q, 'egle@demo.shiftlex.lt');
      expect((await q("select request_unavailable('2026-10-29', '2026-10-29', 'Exam at university', true) as m"))[0].m).toBe('Roberta');
      await refused(q, () => q("select request_unavailable('2026-10-29', '2026-10-30', null, false)"), 'days:overlap');
      await refused(q, () => q("select request_unavailable('2026-10-20', '2026-10-21', null, false)"), 'days:past');
      await as(q, 'b-001@demo.shiftlex.lt');
      expect(await q('select 1 from unavailable_requests')).toEqual([]);                   // a colleague does not see it (nor the reason)
      expect(await q("select * from cant_work(array[(select id from workers limit 1)], '2026-11-01', '2026-11-30')")).toEqual([]);

      await as(q, 'roberta@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      const [branch] = await q("select id from branches where letter = 'B'");
      const [card] = await daysCards(q, branch.id);
      expect(card).toMatchObject({ worker_name: 'Eglė S.', from_day: '2026-10-29', to_day: '2026-10-29', reason: 'Exam at university', wants_extra: true, planned: [] });
      const week = await availability(q, branch.id, '2026-10-26', '2026-11-01');
      expect(week.days.map((d) => [d.day, d.status])).toEqual([['2026-10-29', 'waiting']]);
      expect(week.extra).toEqual([egle]);
      expect((await q('select answer_unavailable($1, true, null) as r', [card.id]))[0].r).toContain('Eglė S. can’t work Thu 29 Oct: noted on the schedule');

      // Jonas reports sick on Thu 29: Eglė is his pair partner, but she said she can't work that day
      await as(q, 'b-001@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [await shiftOn(q, 'B-001', '2026-10-29')]))[0].id;
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const her = (await rankCandidates(q, cover.id)).find((c) => c.code === 'B-002')!;
      expect(her).toMatchObject({ cantWork: true, wantsExtra: true });
      expect(await sendOffer(q, cover.id, her.id, { userId: roberta, role: 'manager' })).toBe('Eglė S. cannot be offered: they said they can’t work that day.');
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Noted that you can’t work: Thu 29 Oct');
    });
  });
});

describe('a work certificate, or a change of personal data', () => {
  it('saved only when the manager confirms; nobody else sees the values; a certificate lands in Documents', async () => {
    await scene(async (q) => {
      await as(q, 'egle@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');
      const [{ phone: oldPhone }] = await q('select phone from v_workers where id = $1', [egle]);
      await refused(q, () => q("select request_data('phone', 'call me', null)"), 'data:phone');
      await refused(q, () => q("select request_data('bank_account', 'LT12 1000 0111 0100 1001', null)"), 'data:iban');   // one digit wrong
      expect((await q("select request_data('phone', '+370 600 12345', null) as m"))[0].m).toBe('Roberta');
      await refused(q, () => q("select request_data('phone', '+370 600 99999', null)"), 'data:open');
      await q("select request_data('bank_account', 'lt12 1000 0111 0100 1000', null)");   // the published example IBAN
      await q("select request_data('certificate', null, 'for a bank loan')");
      expect((await q('select phone from v_workers where id = $1', [egle]))[0].phone).toBe(oldPhone);   // nothing changed yet
      expect((await q("select new_value from data_requests where kind = 'bank_account'"))[0].new_value).toBe('LT121000011101001000');

      for (const email of ['b-001@demo.shiftlex.lt', 'povilas@demo.shiftlex.lt']) {
        await as(q, email);
        expect(await q('select 1 from data_requests')).toEqual([]);
        expect(await q('select 1 from worker_private')).toEqual([]);
        await refused(q, () => q("select answer_data((select id from data_requests limit 1), true, null, null, null)"), /Request not found|null value/);
      }

      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const [branch] = await q("select id from branches where letter = 'B'");
      const cards = await dataCards(q, branch.id);
      expect(cards.map((c) => c.kind).sort()).toEqual(['bank_account', 'certificate', 'phone']);
      for (const c of cards) {
        const cert = c.kind === 'certificate' ? await certificateFor(q, c.id, 'Roberta') : null;
        await q('select answer_data($1, true, null, $2, $3)', [c.id, cert?.filename ?? null, cert?.file ?? null]);
      }
      expect((await q('select phone from v_workers where id = $1', [egle]))[0].phone).toBe('+370 600 12345');
      expect((await q('select bank_account from worker_private where worker_id = $1', [egle]))[0].bank_account).toBe('LT121000011101001000');
      expect(roberta).toBeTruthy();

      // the change log names the request, never the values
      await as(q, 'lina@demo.shiftlex.lt');
      const log = JSON.stringify(await q("select detail from audit_log where action like 'data_request.%'"));
      expect(log).toContain('bank_account');
      expect(log).not.toContain('LT12');
      expect(log).not.toContain('600 12345');

      await as(q, 'egle@demo.shiftlex.lt');
      const [cert] = await q("select filename, mime, content from worker_files where kind = 'work_certificate'");
      expect(cert.mime).toBe('application/pdf');
      expect(Buffer.from(cert.content).subarray(0, 5).toString()).toBe('%PDF-');
      expect(await inbox(q)).toEqual(expect.arrayContaining(['Your phone number was changed', 'Your bank account was changed', 'Your work certificate is ready']));
      await as(q, 'b-001@demo.shiftlex.lt');
      expect(await q("select 1 from worker_files where kind = 'work_certificate'")).toEqual([]);
    });
  });
});

describe('the answers a worker reads', () => {
  it('every kind ends with "Sent to … You’ll get the answer here and in Inbox."; error codes become sentences', () => {
    expect(TEXTS.en.sentTo('Roberta')).toBe('Sent to Roberta. You’ll get the answer here and in Inbox.');
    expect(TEXTS.en.sentSwap('Jonas P.', 'Roberta')).toMatch(/You’ll get the answer here and in Inbox\.$/);
    expect(TEXTS.en.usesLine(3, 15)).toBe('This uses 3 of your days · 15 left after');
    expect(requestError(TEXTS.en, 'swap:open')).toBe('One of these shifts is already in a swap that is not answered yet.');
    expect(requestError(TEXTS.lt, 'data:iban')).toContain('IBAN');
    expect(requestError(TEXTS.en, 'holiday:left:5:3')).toBe('This needs 5 days, but you have only 3 left.');
  });
});
