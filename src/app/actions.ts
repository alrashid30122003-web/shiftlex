'use server';
// "Try the demo" on the home page: logs in as Manager B of the demonstration (its password is public, it is on the
// login page) and opens the schedule in demo mode, the pretend clock of the demo story.
import { redirect } from 'next/navigation';
import { asUser } from '@/lib/db';
import { startSession } from '@/lib/session';
import { getClock, setClockMode } from '@/lib/clock';
import { homeTexts } from '@/lib/home-texts';

const DEMO_MANAGER = 'roberta@demo.shiftlex.lt';

export async function tryDemo(lang: string) {
  let token: string | null = null;
  try {
    [{ token }] = await asUser(null, (q) => q<{ token: string | null }>('select login($1, $2) as token', [DEMO_MANAGER, 'demo-demo']));
  } catch {
    token = null;
  }
  if (!token) redirect('/login?error=' + encodeURIComponent(homeTexts(lang).demoMissing));
  await startSession(token);
  const [{ id }] = await asUser(null, (q) => q<{ id: string }>('select user_for_session($1) as id', [token]));
  // the demonstration's clock: switched on only if the site is on the real clock now
  await asUser(id, async (q) => { if (!(await getClock(q)).demo) await setClockMode(q, false); });
  redirect('/schedule');
}
