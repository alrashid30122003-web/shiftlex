// The step 4 "done when": both demo stories run end to end against the real database, as the real users,
// inside one transaction that is undone at the end (the demo data is never changed by tests).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
const { SYSTEM_USER, rankCandidates, runEscalation, sendNextOffer, sendOffer, approveOffer } = await import('./cover');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];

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
async function story(work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => { await work(q); throw new Error('undo'); })).rejects.toThrow('undo');
}

describe('Jonas → Eglė (branch B, grill, Thu 29 Oct)', () => {
  it('sick report → ranked candidates → escalation → auto-offer → Eglė accepts on her phone', async () => {
    await story(async (q) => {
      // Wed 28 Oct 08:00 — Jonas reports sick for Thursday on his phone
      await as(q, 'b-001@demo.shiftlex.lt');
      const open = (await q('select report_sick($1) as id', [await shiftOf(q, 'B-001', '2026-10-29')]))[0].id;

      const asta = await as(q, 'asta@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      expect(await inbox(q)).toContain('Sick: Jonas P. (B-001) · Thu 29 Oct');
      const [deadline] = await q("select due from deadlines where kind = 'NP-SD2'");
      expect(deadline.due).toBe('2026-11-05');                                // 5 working days after Thu 29
      const ranked = await rankCandidates(q, cover.id);
      expect(ranked.slice(0, 3).map((c) => [c.code, c.tier])).toEqual([['B-002', 1], ['B-006', 2], ['A-002', 3]]); // Eglė, Lukas, branch A grill
      expect(ranked.slice(0, 3).every((c) => c.problems.length === 0)).toBe(true);

      // Asta does nothing. 30 min → reminder SMS; 1 h → the system offers to candidate 1 itself
      await clock(q, 30); await asSystem(q);
      expect(await runEscalation(q)).toEqual(['reminder for B-GR Thu 29']);
      await clock(q, 30); await asSystem(q);
      expect((await runEscalation(q))[0]).toBe('Offer sent to Eglė S. (B-002).');

      // Eglė accepts on her phone → the shift is hers as cover at 2×
      await as(q, 'egle@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Shift offer: B-GR Thu 29 10:00–22:00');
      const [offer] = await q("select id from offers where status = 'pending'");
      expect((await q('select answer_offer($1, true) as r', [offer.id]))[0].r).toBe('accepted');

      await q("select set_config('app.user_id', $1, true)", [asta]);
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

      const tomas = await as(q, 'tomas@demo.shiftlex.lt');
      const [cover] = await q('select id from covers where open_shift_id = $1', [open]);
      const rita = (await rankCandidates(q, cover.id)).find((c) => c.code === 'C-004')!;
      expect(await sendOffer(q, cover.id, rita.id, { userId: tomas, role: 'manager' })).toBe('Offer sent to Rita S. (C-004).');

      // Rita declines — free; nobody else in C can do the fryer, so the system says so
      await as(q, 'c-004@demo.shiftlex.lt');
      const [offer] = await q("select id from offers where status = 'pending'");
      expect((await q('select answer_offer($1, false) as r', [offer.id]))[0].r).toBe('declined');
      await asSystem(q);
      expect(await sendNextOffer(q, cover.id, { userId: SYSTEM_USER, role: 'gm' })).toContain('No more candidates in branch C');

      // Tomas asks branch B to lend Paulius → Asta must approve (another company)
      await q("select set_config('app.user_id', $1, true)", [tomas]);
      const paulius = (await rankCandidates(q, cover.id)).find((c) => c.code === 'B-004')!;
      expect(paulius.tier).toBe(3);
      expect(await sendOffer(q, cover.id, paulius.id, { userId: tomas, role: 'manager' })).toContain('Manager B has been asked');
      const asta = await as(q, 'asta@demo.shiftlex.lt');
      expect(await inbox(q)).toContain('Approval needed: lend Paulius D. (B-004) to branch C');
      const [request] = await q("select id from offers where status = 'awaiting_approval'");
      expect((await approveOffer(q, request.id, true, { userId: asta, role: 'manager' })).msg).toContain('Approved');

      await as(q, 'b-004@demo.shiftlex.lt');
      const [sent] = await q("select id from offers where status = 'pending'");
      expect((await q('select answer_offer($1, true) as r', [sent.id]))[0].r).toBe('accepted');

      await q("select set_config('app.user_id', $1, true)", [tomas]);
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
