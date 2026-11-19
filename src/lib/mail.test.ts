// Real e-mail: the waiting list in the database and the job that sends it. No e-mail leaves the computer in these
// tests: the "service" is a list the test fills. Everything in the database is undone at the end of each test.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { SYSTEM_USER } = await import('./cover');
const { setClockMode } = await import('./clock');
const { letter, mailSettings, sendDueMail, transportFor } = await import('./mail');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
type Mail = { to: string; subject: string; text: string };
vi.setConfig({ testTimeout: 60_000 });

const who = (q: Q, id: string | null) => q("select set_config('app.user_id', $1, true)", [id ?? '']);
async function as(q: Q, email: string) {
  await who(q, null);
  const [{ token }] = await q<{ token: string }>('select login($1, $2) as token', [email, 'demo-demo']);
  const [{ id }] = await q<{ id: string }>('select user_for_session($1) as id', [token]);
  await who(q, id);
  return id;
}
async function undone(work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => { await work(q); throw new Error('undo'); })).rejects.toThrow('undo');
}
const SITE = 'https://shiftlex.example';
const settings = (onlyTo: string | null = null) => ({ ...mailSettings({ MAIL_PROVIDER: 'resend', MAIL_API_KEY: 'test-key-not-real', SITE_URL: SITE }), onlyTo });
const ADDRESS = 'nauja@mail-test.example';
const SECRET = 'Sick: Jonas P. (B-001) · Thu 29 Oct';   // what must never appear in an e-mail

// Roberta (manager of B) puts the website on the real date, adds a cook and gives her a login of her own.
async function cookWithLogin(q: Q, realDate = true) {
  await as(q, 'roberta@demo.shiftlex.lt');
  if (realDate) await setClockMode(q, true);
  const [w] = await q<{ id: string }>("insert into workers (branch_id, full_name) values (my_branch(), 'Nauja Testė') returning id");
  await q('select * from create_login($1, $2)', [w.id, ADDRESS]);
  return w.id;
}
const tell = (q: Q, worker: string, urgent = true) => q('select notify(null, $1, $2, $3, $4, true, $5)', [worker, SECRET, 'B-GR 10:00–22:00 is open.', '/schedule', urgent]);
// The waiting list as the general manager of the group sees it (a manager or a worker sees only e-mails to themselves);
// afterwards the same person as before is asking again.
async function list(q: Q) {
  const [{ me }] = await q<{ me: string }>("select current_setting('app.user_id', true) as me");
  await as(q, 'lina@demo.shiftlex.lt');
  const rows = await q<{ sent: boolean; tries: number; send_error: string | null; title: string }>(
    "select sent_at is not null as sent, tries, send_error, title from notifications where channel = 'email' and at >= now() order by id");
  await who(q, me || null);
  return rows;
}
// run the job as the system's own user with a pretend service
async function run(q: Q, onlyTo: string | null = null, fail?: string) {
  const sent: Mail[] = [];
  await who(q, SYSTEM_USER);
  const lines = await sendDueMail(q, async (m) => { if (fail) throw new Error(fail); sent.push(m); }, settings(onlyTo));
  return { sent, lines };
}

describe('the e-mail itself', () => {
  it('says only that something is waiting, with a link to the Inbox', () => {
    const one = letter('Nauja', 1, SITE);
    expect(one.subject).toBe('ShiftLex: 1 new message for you');
    expect(one.text).toContain('Hello Nauja,');
    expect(one.text).toContain(`${SITE}/inbox`);
    expect(one.text).toContain('does not show the message itself');
    expect(letter('Nauja', 3, SITE).subject).toBe('ShiftLex: 3 new messages for you');
    expect(letter('Nauja', 1, SITE, 'Nauja').text).toContain('This one was meant for Nauja.');
  });
  it('is switched off until a service and a key are set', () => {
    expect(mailSettings({}).provider).toBeNull();
    expect(mailSettings({ MAIL_PROVIDER: 'resend' }).provider).toBeNull();                       // no key
    expect(mailSettings({ MAIL_PROVIDER: 'pigeon', MAIL_API_KEY: 'x' }).provider).toBeNull();    // unknown service
    expect(transportFor(mailSettings({}))).toBeNull();
    const s = mailSettings({ MAIL_PROVIDER: 'brevo', MAIL_API_KEY: 'k', MAIL_ONLY_TO: ' me@mail-test.example ', SITE_URL: 'https://x.example/' });
    expect([s.provider, s.onlyTo, s.site]).toEqual(['brevo', 'me@mail-test.example', 'https://x.example']);
    expect(transportFor(s)).toBeTypeOf('function');
  });
});

describe('the waiting list and the job', () => {
  it('a message for a person with a login of their own becomes ONE e-mail without the message in it', async () => {
    await undone(async (q) => {
      const worker = await cookWithLogin(q);
      await tell(q, worker); await tell(q, worker);                       // two messages wait for her
      expect((await list(q)).map((r) => [r.sent, r.title])).toEqual([[false, 'E-mail: a message is waiting in ShiftLex'], [false, 'E-mail: a message is waiting in ShiftLex']]);

      const { sent, lines } = await run(q);
      expect(sent).toHaveLength(1);                                       // one e-mail, not two
      expect(sent[0].to).toBe(ADDRESS);
      expect(sent[0].subject).toBe('ShiftLex: 2 new messages for you');
      expect(sent[0].text).toContain(`${SITE}/inbox`);
      for (const word of ['Sick', 'Jonas', 'B-001', 'B-GR', '29 Oct']) expect(sent[0].text + sent[0].subject).not.toContain(word);
      expect(lines).toEqual(['e-mail to Nauja']);
      expect((await list(q)).map((r) => [r.sent, r.tries])).toEqual([[true, 1], [true, 1]]);
      expect((await run(q)).sent).toEqual([]);                            // nothing is sent twice
    });
  });
  it('the trial setting sends every e-mail to one address and says whom it was meant for', async () => {
    await undone(async (q) => {
      await tell(q, await cookWithLogin(q));
      const { sent, lines } = await run(q, 'owner@mail-test.example');
      expect(sent.map((m) => m.to)).toEqual(['owner@mail-test.example']);
      expect(sent[0].text).toContain('This one was meant for Nauja.');
      expect(sent[0].text).not.toContain(ADDRESS);                        // her address is not passed on
      expect(lines).toEqual(['e-mail to Nauja (trial address)']);
    });
  });
  it('no e-mail in demo mode, none for the shared logins of the demonstration, none for a login that is switched off', async () => {
    await undone(async (q) => {
      const worker = await cookWithLogin(q, false);                       // demo mode
      await tell(q, worker);
      expect(await list(q)).toEqual([]);
      await setClockMode(q, true);                                        // the real date
      const [egle] = await q<{ id: string }>("select id from v_workers where code = 'B-002'");
      await tell(q, egle.id);                                             // Eglė has only a login of the demonstration
      expect(await list(q)).toEqual([]);
      const [{ user_id }] = await q<{ user_id: string }>('select user_id from logins_of(my_branch()) where worker_id = $1', [worker]);
      await q('select set_login_active($1, false)', [user_id]);
      await tell(q, worker);
      expect(await list(q)).toEqual([]);
      await q('select set_login_active($1, true)', [user_id]);
      await tell(q, worker);
      expect(await list(q)).toHaveLength(1);
    });
  });
  it('a failure is written down and tried again, three times at most', async () => {
    await undone(async (q) => {
      await tell(q, await cookWithLogin(q));
      expect((await run(q, null, 'resend answered 403: not allowed')).lines).toEqual(['e-mail to Nauja failed (resend answered 403: not allowed)']);
      expect(await list(q)).toMatchObject([{ sent: false, tries: 1, send_error: 'resend answered 403: not allowed' }]);
      await run(q, null, 'timeout'); await run(q, null, 'timeout');
      expect(await list(q)).toMatchObject([{ sent: false, tries: 3, send_error: 'timeout' }]);
      expect((await run(q)).sent).toEqual([]);                            // given up: not tried a fourth time
    });
  });
  it('without a service nothing is sent and the list simply waits', async () => {
    await undone(async (q) => {
      await tell(q, await cookWithLogin(q));
      await who(q, SYSTEM_USER);
      expect(await sendDueMail(q, undefined, mailSettings({}))).toEqual([]);
      expect(await list(q)).toMatchObject([{ sent: false, tries: 0 }]);
    });
  });
  it('a message that is not urgent waits for the morning when it comes at night', async () => {
    await undone(async (q) => {
      await tell(q, await cookWithLogin(q), false);
      await as(q, 'lina@demo.shiftlex.lt');
      const [row] = await q<{ wait: boolean; night: boolean }>(
        `select deliver_at > at as wait,
                ((now() at time zone 'Europe/Vilnius')::time >= s.quiet_from or (now() at time zone 'Europe/Vilnius')::time < s.quiet_to) as night
         from notifications, settings s where channel = 'email' and at >= now()`);
      expect(row.wait).toBe(row.night);                                   // held back exactly during the quiet hours
      expect((await run(q)).sent).toHaveLength(row.night ? 0 : 1);
    });
  });
  it('only the system’s own job can read the waiting list; a general manager sees the log of the own group, without addresses', async () => {
    await undone(async (q) => {
      const worker = await cookWithLogin(q);
      await tell(q, worker);
      expect(await q('select * from mail_due()')).toEqual([]);            // Roberta, a manager: nothing
      await q('savepoint attempt');
      await expect(q("select mail_done(array[1]::bigint[], null)")).rejects.toThrow('Not allowed');
      await q('rollback to savepoint attempt');
      await as(q, 'lina@demo.shiftlex.lt');                               // the general manager of the group
      expect(await q('select * from mail_due()')).toEqual([]);
      const log = await q("select n.title, p.full_name from notifications n join profiles p on p.user_id = n.to_user where n.channel = 'email' and n.at >= now()");
      expect(log).toEqual([{ title: 'E-mail: a message is waiting in ShiftLex', full_name: 'Nauja Testė' }]);
      // a restaurant that signed up by itself sees nothing of it
      await who(q, null);
      await q("select sign_up('Kavinė Testas', '', 'Ona Testė', 'owner@mail-test.example', 'four small green apples')");
      const [{ token }] = await q<{ token: string }>("select login('owner@mail-test.example', 'four small green apples') as token");
      await who(q, (await q<{ id: string }>('select user_for_session($1) as id', [token]))[0].id);
      expect(await q("select 1 from notifications where channel = 'email'")).toEqual([]);
    });
  });
});
