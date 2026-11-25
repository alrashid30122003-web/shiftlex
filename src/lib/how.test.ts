// "Getting started" on the manager's Schedule and the "How do I…?" page (25 Nov 2026): every card has exactly three
// steps in English and Lithuanian, every "Show me" opens a page that exists, every "?" popup that points to a card
// points to a real one, the checklist ticks itself from the data, and "Hide this list" is remembered per login.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CARD_FOR_TOPIC, HOW_TEXTS, MANAGER_CARDS, SHOW_ME, WORKER_CARDS } from './how-texts';
import { HELP } from './help';
import { gettingStarted, type GsFacts } from './getting-started';
import { SCHEDULE_TEXTS } from './schedule-texts';

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}
const { asUser } = await import('./db');
type Q = Parameters<Parameters<typeof asUser>[1]>[0];
vi.setConfig({ testTimeout: 30_000 });

async function scene(email: string, work: (q: Q) => Promise<void>) {
  await expect(asUser(null, async (q) => {
    const [{ token }] = await q('select login($1, $2) as token', [email, 'demo-demo']);
    const [{ id }] = await q('select user_for_session($1) as id', [token]);
    await q("select set_config('app.user_id', $1, true)", [id]);
    await work(q);
    throw new Error('undo');
  })).rejects.toThrow('undo');
}

describe('How do I…?', () => {
  const all = [...MANAGER_CARDS, ...WORKER_CARDS];
  it('has the asked situations: 7 for managers, 4 for workers', () => {
    expect(MANAGER_CARDS).toHaveLength(7);
    expect(WORKER_CARDS).toHaveLength(4);
    expect(all.map((id) => HOW_TEXTS.en.cards[id].title)).toEqual([
      'Someone is sick tomorrow', 'A worker wants to leave early', 'A busy day is coming', 'A new person starts', 'Someone leaves',
      'It is the end of the month', 'I need staff from another branch', 'I’m sick', 'I want holiday', 'I want to swap a shift', 'My document runs out']);
  });

  it('gives every card exactly three steps, in English and in Lithuanian', () => {
    expect(Object.keys(HOW_TEXTS.lt).sort()).toEqual(Object.keys(HOW_TEXTS.en).sort());
    for (const id of all) for (const lang of ['en', 'lt'] as const) {
      const c = HOW_TEXTS[lang].cards[id];
      expect(c.title.length, `${lang} ${id}`).toBeGreaterThan(3);
      expect(c.steps, `${lang} ${id}`).toHaveLength(3);
      for (const step of c.steps) expect(step.length, `${lang} ${id}`).toBeLessThan(260);   // short: a card, not a manual
    }
  });

  it('"Show me" opens a page that exists', () => {
    for (const id of all) {
      const path = SHOW_ME[id].split(/[?#]/)[0];
      expect(existsSync(`src/app${path}/page.tsx`), `${id}: ${path}`).toBe(true);
    }
  });

  it('every "?" popup that points to a card points to a real one', () => {
    for (const [topic, card] of Object.entries(CARD_FOR_TOPIC)) {
      expect(Object.keys(HELP), topic).toContain(topic);
      expect(all as readonly string[]).toContain(card);
    }
  });
});

describe('Getting started', () => {
  const t = SCHEDULE_TEXTS.en;
  const links = { stations: '/staff#stations', staff: '/staff?add=1', invite: '/staff?f=nologin', patterns: '/patterns', week: '/schedule?week=next', sick: '/schedule?move=x' };
  const fresh: GsFacts = { stations: 0, workers: 0, withoutLogin: 0, patterns: 0, nextWeek: 45, nextPlanned: false, nextSent: false, demo: false, sickTried: false };

  it('a restaurant that just signed up: five steps, nothing done, "Make next week" first asks for a work pattern', () => {
    const items = gettingStarted(fresh, links, t);
    expect(items.map((x) => x.label)).toEqual(['Check your stations', 'Add your staff', 'Invite them', 'Make next week', 'Send it to workers']);
    expect(items.every((x) => !x.done)).toBe(true);
    expect(items.find((x) => x.key === 'week')).toMatchObject({ href: '/patterns', hint: 'first draw a work pattern' });
  });

  it('ticks each step from the data, and offers the sick-report try-out only in the demonstration', () => {
    const half = gettingStarted({ ...fresh, stations: 9, workers: 18, withoutLogin: 3, patterns: 1, nextPlanned: true, demo: true }, links, t);
    expect(half.map((x) => `${x.key}:${x.done ? '✓' : '·'}`)).toEqual(['stations:✓', 'staff:✓', 'invite:·', 'week:✓', 'send:·', 'sick:·']);
    expect(half.find((x) => x.key === 'invite')!.hint).toBe('3 still without a login');
    expect(half.find((x) => x.key === 'sick')!.label).toBe('Try “Someone is sick” in demo');
    const done = gettingStarted({ ...fresh, stations: 9, workers: 18, patterns: 1, nextPlanned: true, nextSent: true, demo: true, sickTried: true }, links, t);
    expect(done.every((x) => x.done)).toBe(true);   // then the card is not shown any more
  });

  it('has every checklist text in Lithuanian too', () => {
    expect(Object.keys(SCHEDULE_TEXTS.lt.gsItems).sort()).toEqual(Object.keys(SCHEDULE_TEXTS.en.gsItems).sort());
    expect(SCHEDULE_TEXTS.lt.gsCount(2, 6)).toBe('atlikta 2 iš 6');
  });

  it('"Hide this list" is remembered for that login only', async () => {
    await scene('roberta@demo.shiftlex.lt', async (q) => {
      const mine = async () => (await q<{ h: boolean }>('select getting_started_hidden as h from profiles where user_id = app_user()'))[0].h;
      expect(await mine()).toBe(false);
      await q('select set_my_getting_started(true)');
      expect(await mine()).toBe(true);
      const [{ n }] = await q<{ n: number }>('select count(*)::int as n from profiles where getting_started_hidden');
      expect(n).toBe(1);
    });
  });
});
