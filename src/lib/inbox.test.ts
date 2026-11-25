// The worker's Inbox (25 Nov 2026): what kind each message is, its one action (saved once, with the time), workers
// told when their week is sent or a manager changes a shift, "How we reach you", the managers' "Sent messages" log, and
// the demo button that gives Eglė five example messages. As the real demo users on Wed 28 Oct 2026, undone at the end.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { TEXTS } from './worker-texts';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { rankCandidates, sendOffer } = await import('./cover');
const { DEMO_START } = await import('./clock');
const { publishWeek } = await import('./publish');
const { generateFromPatterns } = await import('./generate');
const { sendHoliday } = await import('./holiday');
const { fillDemoInbox } = await import('./demo-inbox');
const { offerProblems } = await import('./offer-answer');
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
const shiftOn = async (q: Q, code: string, day: string) => (await q("select id from v_shifts where worker_code = $1 and day = $2 and kind = 'planned'", [code, day]))[0]?.id as string;
const box = async (q: Q) => q<{ id: number; title: string; body: string | null; kind: string; ref_id: string | null; acted: string | null }>(
  "select id, title, body, kind, ref_id, acted from notifications where channel = 'inbox' and (to_user = app_user() or to_worker = my_worker()) order by id");
const titles = async (q: Q) => (await box(q)).map((n) => n.title);

describe('what kind a message is, and its one action', () => {
  it('the kind comes from what the message is about; old messages get it too', async () => {
    await scene(async (q) => {
      const kinds = await q(`select notice_kind('Shift offer: B-GR Thu 29 Oct 10:00–22:00', '/me') a, notice_kind('Can you do Thu 29 Oct …', '/me') b,
        notice_kind('Jonas asks to swap a shift with you', '/requests#incoming') c, notice_kind('Holiday approved · 01.11–02.11', '/requests') d,
        notice_kind('Your hygiene certificate expires in 30 days', '/papers#documents') e, notice_kind('Your contract is here', '/papers#contract') f`);
      expect(kinds[0]).toEqual({ a: 'offer', b: 'offer', c: 'question', d: 'answer', e: 'document', f: 'notice' });
    });
  });

  it('an offer message knows its offer: Accept is saved once with the time; the wrong action or another person cannot', async () => {
    await scene(async (q) => {
      await as(q, 'b-001@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [await shiftOn(q, 'B-001', '2026-10-29')]))[0].id;
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const egle = await idOf(q, 'B-002');
      await sendOffer(q, cover.id, (await rankCandidates(q, cover.id)).find((c) => c.id === egle)!.id, { userId: roberta, role: 'manager' });
      const [offer] = await q("select id from offers where status = 'pending'");

      await as(q, 'egle@demo.shiftlex.lt');
      const n = (await box(q)).find((x) => x.kind === 'offer')!;
      expect(n).toMatchObject({ title: 'Shift offer: B-GR Thu 29 Oct 10:00–22:00', ref_id: offer.id });
      await refused(q, () => q("select act_on_notice($1, 'ok')", [n.id]), 'This message has another action');
      await as(q, 'b-003@demo.shiftlex.lt');
      await refused(q, () => q("select act_on_notice($1, 'accepted')", [n.id]), 'Message not found');
      await as(q, 'egle@demo.shiftlex.lt');
      // Eglė is in her long week (5 shifts of 10 paid hours): one more makes 60, which is allowed. Before 25 Nov the
      // check forgot the unpaid breaks, counted 72 hours and refused her on the website.
      const [o] = await q('select day::text as day, start_time, end_time, rate, zone from offers where id = $1', [offer.id]);
      expect(await offerProblems(q, egle, o)).toEqual([]);
      await q('select answer_offer($1, true)', [offer.id]);
      const [first] = await q("select act_on_notice($1, 'accepted') as t", [n.id]);
      await q("update settings set demo_now = demo_now + interval '1 hour'");
      const [again] = await q("select act_on_notice($1, 'declined') as t", [n.id]);      // only once: the first time stays
      expect(again.t).toEqual(first.t);
      expect((await q('select acted, read_at is not null as read from notifications where id = $1', [n.id]))[0]).toEqual({ acted: 'accepted', read: true });
    });
  });
});

describe('workers are told when their week is sent and when a manager changes a shift', () => {
  it('sending week 45: each worker who works that week gets “Week 45 schedule is out …”', async () => {
    await scene(async (q) => {
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const [branch] = await q("select id from branches where letter = 'B'");
      await generateFromPatterns(q, branch.id, '2026-11-02');
      await publishWeek(q, roberta, branch.id, '2026-11-02');
      await as(q, 'egle@demo.shiftlex.lt');
      const sent = (await box(q)).filter((x) => x.kind === 'schedule');
      expect(sent).toHaveLength(1);
      expect(sent[0].title).toMatch(/^Week 45 schedule is out: \d+ shifts?, the first on \w{3} \d+ Nov$/);
    });
  });

  it('a manager’s change of a sent week is told at once (with the reason); the answer to a request is not told twice', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      await q("update shifts set start_time = '12:00', note = 'Times changed: delivery comes later' where id = $1", [await shiftOn(q, 'B-002', '2026-10-30')]);
      const sat = await shiftOn(q, 'B-002', '2026-10-31');
      await q("update shifts set worker_id = $1, note = 'Moved from Eglė S.' where id = $2", [await idOf(q, 'B-003'), sat]);
      await as(q, 'egle@demo.shiftlex.lt');
      const mine = (await box(q)).filter((x) => x.kind === 'schedule');
      expect(mine.map((x) => [x.title, x.body])).toEqual([
        ['Your shift on Fri 30 Oct was changed: 12:00–22:00', 'Delivery comes later. Changed by Roberta.'],
        ['You are not planned on Sat 31 Oct any more', 'Changed by Roberta.'],   // a move without a reason
      ]);
      await as(q, 'b-003@demo.shiftlex.lt');
      expect(await titles(q)).toContain('You were added on Sat 31 Oct: 10:00–22:00');

      // a paid holiday: the answer says it; no extra "your shift was changed"
      await as(q, 'egle@demo.shiftlex.lt');
      const egle = await idOf(q, 'B-002');   // she can see herself
      await sendHoliday(q, egle, '2026-11-01', '2026-11-01');
      await as(q, 'roberta@demo.shiftlex.lt');
      await q("select answer_holiday((select id from holiday_requests where status = 'waiting'), true, null)");
      await as(q, 'egle@demo.shiftlex.lt');
      const after = await titles(q);
      expect(after).toContain('Holiday approved · 01.11–01.11 · 19 days left');
      expect(after.filter((x) => x.includes('Sun 1 Nov'))).toEqual([]);
    });
  });
});

describe('how a worker is reached', () => {
  it('text messages off: Inbox only; the choice and the language are her own', async () => {
    await scene(async (q) => {
      const egle = await idOf(q, 'B-002');
      await as(q, 'egle@demo.shiftlex.lt');
      await q('select set_my_reach(false, true)');
      await q("select set_my_lang('lt')");
      await as(q, 'roberta@demo.shiftlex.lt');
      await q("update shifts set start_time = '12:00', note = 'Times changed: delivery' where id = $1", [await shiftOn(q, 'B-002', '2026-10-30')]);
      await q("update shifts set start_time = '12:00', note = 'Times changed: delivery' where id = $1", [await shiftOn(q, 'B-001', '2026-10-29')]);
      const sms = await q("select o_person from sent_log() where o_channel = 'sms'");
      expect(sms.map((r) => r.o_person)).toEqual(['Jonas P.']);                      // Eglė switched text messages off
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await titles(q)).toEqual(['Pakeista Jūsų pamaina spalio 30 d.: 12:00–22:00']);
      expect(egle).toBeTruthy();
    });
  });
});

describe('Sent messages', () => {
  it('a manager sees their own restaurant, the general manager all, a worker nothing; never a phone number', async () => {
    await scene(async (q) => {
      await as(q, 'roberta@demo.shiftlex.lt');
      await q("update shifts set start_time = '12:00', note = 'Times changed: x' where id = $1", [await shiftOn(q, 'B-002', '2026-10-30')]);
      await as(q, 'povilas@demo.shiftlex.lt');
      await q("update shifts set start_time = '12:00', note = 'Times changed: x' where id = $1", [await shiftOn(q, 'C-003', '2026-10-29')]);
      const branches = async () => [...new Set((await q('select o_branch from sent_log()')).map((r) => r.o_branch))].sort();
      expect(await branches()).toEqual(['C']);
      await as(q, 'roberta@demo.shiftlex.lt');
      expect(await branches()).toEqual(['B']);
      await as(q, 'lina@demo.shiftlex.lt');
      expect(await branches()).toEqual(['B', 'C']);
      expect(JSON.stringify(await q('select * from sent_log()'))).not.toMatch(/\+370/);
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await q('select * from sent_log()')).toEqual([]);
    });
  });
});

describe('the demo button', () => {
  it('gives Eglė the five example messages, each with its own action, and the matching text messages', async () => {
    await scene(async (q) => {
      const roberta = await as(q, 'roberta@demo.shiftlex.lt');
      const done = await fillDemoInbox(q, { userId: roberta, role: 'manager' });
      expect(done.filter((d) => d.includes('not done'))).toEqual([]);
      await as(q, 'egle@demo.shiftlex.lt');
      const mine = await box(q);
      const got = (re: RegExp) => mine.find((x) => re.test(x.title));
      expect(got(/^Shift offer: B-GR Thu 29 Oct 10:00–22:00$/)?.kind).toBe('offer');
      expect(got(/^Week 45 schedule is out: /)?.kind).toBe('schedule');
      expect(got(/^Holiday approved · 09\.11–12\.11 · \d+ days left$/)?.kind).toBe('answer');
      expect(got(/^Your hygiene certificate expires in 30 days — upload the new one$/)?.kind).toBe('document');
      expect(got(/^Your shift on Sat 31 Oct was changed: \d\d:\d\d–\d\d:\d\d$/)?.kind).toBe('schedule');
      await as(q, 'roberta@demo.shiftlex.lt');
      const sms = (await q("select o_text from sent_log() where o_channel = 'sms' and o_person = 'Eglė S.'")).map((r) => r.o_text);
      for (const re of [/^Shift offer/, /^Week 45 schedule is out/, /^Holiday approved/, /^Your hygiene certificate/, /^Your shift on Sat 31 Oct/]) {
        expect(sms.some((x) => re.test(x)), String(re)).toBe(true);
      }
      // only in demo mode
      await as(q, 'lina@demo.shiftlex.lt');
      await q('update settings set demo_now = null');
      await refused(q, () => fillDemoInbox(q, { userId: roberta, role: 'manager' }), 'Only in demo mode');
    });
  });
});

describe('the Inbox texts', () => {
  it('the empty Inbox says how she will hear about changes; "You … at …" after an action', () => {
    expect(TEXTS.en.inboxEmpty(true, true)).toBe('No messages. When your shifts change, you’ll see it here and get an SMS.');
    expect(TEXTS.en.inboxEmpty(false, true)).toBe('No messages. When your shifts change, you’ll see it here and get an e-mail.');
    expect(TEXTS.en.did('acknowledged', '14:05')).toBe('You acknowledged at 14:05');
    expect(TEXTS.lt.aAcknowledge).toBe('Susipažinau');
    expect(TEXTS.lt.reachNight).toContain('22:00–08:00');
  });
});
