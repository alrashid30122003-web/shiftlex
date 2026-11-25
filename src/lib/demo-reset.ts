// Whether "Reset demo" (Sent messages page) may run here, and if not, why. It may only run in demo mode, for the
// demonstration restaurants, on a computer where the website may rebuild its own database (PG_ADMIN_URL is set:
// the local one, never online), and only when the database holds nothing of anybody's own (demo_reset_blockers():
// a restaurant that signed up by itself, a login with a real e-mail address). Not in a 'use server' file on purpose:
// it takes a user id, so it must not be callable from the browser.
import { asUser } from './db';

export type ResetState = { demo: boolean; blockers: string[]; local: boolean };

export async function resetDemoState(userId: string): Promise<ResetState> {
  return asUser(userId, async (q) => {
    const [r] = await q<{ demo: boolean; blockers: string[] }>('select (select demo_now is not null from settings) as demo, demo_reset_blockers() as blockers');
    return { demo: Boolean(r?.demo), blockers: r?.blockers ?? [], local: Boolean(process.env.PG_ADMIN_URL) };
  });
}

// The one reason it may not run (null = it may), in the manager's words.
export function resetRefusal(st: ResetState, demoGroup: boolean, t: { onlyDemo: string; resetOffline: string; resetBlocked: string; blocker: Record<string, string> }): string | null {
  if (!demoGroup || !st.demo) return t.onlyDemo;
  if (!st.local) return t.resetOffline;
  if (st.blockers.length) return `${t.resetBlocked} (${st.blockers.map((b) => t.blocker[b] ?? b).join(', ')})`;
  return null;
}
