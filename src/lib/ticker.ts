// The escalation timer for real use.
// On the real date nobody presses clock buttons, so the website's own server runs the escalation job once a minute:
// reminder after 30 min, automatic offer after 1 h, general manager after 6 h, the evening-before alert, expired offers.
// In demo mode the timer leaves everything alone — there the clock buttons run the job, so the stories stay the same.
// On serverless hosting (Netlify) there is no long-running server: a scheduler calls /api/cron instead.
import { asUser, type Query } from './db';
import { getClock } from './clock';
import { SYSTEM_USER, runEscalation } from './cover';
import { mondayReminder } from './busy';
import { sendDueMail } from './mail';
import { paperReminders } from './papers';

// One check. null = demo mode, nothing was looked at; otherwise the list of automatic steps that were due.
export async function escalateIfReal(q: Query): Promise<string[] | null> {
  if ((await getClock(q)).demo) return null;
  return [...await runEscalation(q), ...await mondayReminder(q), ...await paperReminders(q)];   // + papers that run out in 60 / 30 days
  //   // + on Mondays: "busy weekend coming?" to the branch managers
}

// The e-mails that are due ("a message is waiting for you"). Its own step after the check above, so an e-mail service
// that does not answer can never hold up or undo a reminder or an offer. null = demo mode: no e-mail at all.
export async function mailIfReal(q: Query): Promise<string[] | null> {
  if ((await getClock(q)).demo) return null;
  return sendDueMail(q);
}

// Off on serverless hosting and while building; ESCALATION_TIMER=off in .env.local switches it off by hand.
export const timerEnabled = () => process.env.ESCALATION_TIMER !== 'off' && !process.env.NETLIFY && !process.env.AWS_LAMBDA_FUNCTION_NAME
  && process.env.NEXT_PHASE !== 'phase-production-build';

type WithTimer = typeof globalThis & { shiftlexTimer?: ReturnType<typeof setInterval> };

// Started once when the server starts (src/instrumentation.ts).
export function startEscalationTimer(everyMs = 60_000) {
  if (!timerEnabled()) return;
  const g = globalThis as WithTimer;
  if (g.shiftlexTimer) clearInterval(g.shiftlexTimer);   // development: this file was loaded again
  let busy = false, said = '';
  const check = async () => {
    if (busy) return;                                    // the last check is still running
    busy = true;
    try {
      const done = await asUser(SYSTEM_USER, escalateIfReal);
      const mode = done === null ? 'demo mode: paused, the clock buttons run it' : 'real date';
      if (mode !== said) console.log(` ✓ Escalation timer: checks every ${everyMs / 1000} s (${mode})`);
      said = mode;
      if (done?.length) console.log(` ✓ Automatic: ${done.join(' · ')}`);
      if (done !== null) {
        const mails = await asUser(SYSTEM_USER, mailIfReal);
        if (mails?.length) console.log(` ✓ E-mail: ${mails.join(' · ')}`);
      }
    } catch (e) {
      console.error(' ✗ Escalation timer:', (e as Error).message);
    } finally {
      busy = false;
    }
  };
  g.shiftlexTimer = setInterval(check, everyMs);
  g.shiftlexTimer.unref?.();                             // never keeps the server alive by itself
  void check();
}
