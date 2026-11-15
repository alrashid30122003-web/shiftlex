// What "today" is. Real use: the real date and time in Lithuania. Demo mode: the clock is frozen on the demo story's
// day (Wed 28 Oct 2026, week 44) and moves only with the clock buttons, so the stories run the same every time.
// The database decides (settings.demo_now → app_now(), app_today()); pages and buttons ask here, never the computer's clock.
import type { Query } from './db';

export type Clock = { today: string; demo: boolean; label: string };   // '2026-11-16', false, 'Mon 16 Nov 14:05'

// where the demo stories start
export const DEMO_START = '2026-10-28 08:00+02';

export async function getClock(q: Query): Promise<Clock> {
  const [c] = await q<Clock>(`select app_today()::text as today, demo_now is not null as demo,
                                     to_char(app_now() at time zone 'Europe/Vilnius', 'Dy DD Mon HH24:MI') as label from settings`);
  return c;
}

// Switch between the real date and demo mode. Only a manager or the general manager can (row-level security on
// settings); for anyone else nothing changes. The demo clock's position is kept while the real date is used.
export async function setClockMode(q: Query, real: boolean): Promise<Clock> {
  if (real) await q('update settings set demo_saved = demo_now, demo_now = null where demo_now is not null');
  else await q('update settings set demo_now = coalesce(demo_saved, $1::timestamptz) where demo_now is null', [DEMO_START]);
  return getClock(q);
}
