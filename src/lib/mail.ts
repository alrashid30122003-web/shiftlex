// Real e-mail: "a message is waiting for you in ShiftLex".
// The database keeps a waiting list (function notify, migration …_email_queue); this file sends what is due.
// The e-mail never shows the message itself (a sick report, a request, a name): only that something is waiting, and
// a link to the Inbox. So nothing personal leaves ShiftLex, and the e-mail service sees an address and a first name.
//
// Settings in .env.local (never in git; `npm run mail:setup` writes them):
//   MAIL_PROVIDER   resend | brevo
//   MAIL_API_KEY    the key from that service
//   MAIL_FROM       the sender, e.g. "ShiftLex <onboarding@resend.dev>"
//   MAIL_ONLY_TO    (optional) every e-mail goes to THIS address instead of the person's own: for trying it out, and
//                   needed at Resend as long as no domain of your own is verified there
//   SITE_URL        where people open ShiftLex, e.g. http://localhost:3000 (the link in the e-mail)
// Without MAIL_PROVIDER and MAIL_API_KEY nothing is sent: the list waits, and what is older than a day lapses.
import type { Query } from './db';

export type Mail = { to: string; subject: string; text: string };
export type Transport = (mail: Mail) => Promise<void>;   // throws an Error with a short reason when it did not go out
export type MailSettings = { provider: 'resend' | 'brevo' | null; key: string; from: string; onlyTo: string | null; site: string };

export function mailSettings(env: Record<string, string | undefined> = process.env): MailSettings {
  const provider = env.MAIL_PROVIDER === 'resend' || env.MAIL_PROVIDER === 'brevo' ? env.MAIL_PROVIDER : null;
  return {
    provider: provider && env.MAIL_API_KEY ? provider : null,
    key: env.MAIL_API_KEY ?? '',
    from: env.MAIL_FROM || 'ShiftLex <onboarding@resend.dev>',
    onlyTo: env.MAIL_ONLY_TO?.trim() || null,
    site: (env.SITE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  };
}

// 'ShiftLex <a@b.lt>' → { name: 'ShiftLex', email: 'a@b.lt' }
const sender = (from: string) => { const m = /^(.*)<([^>]+)>\s*$/.exec(from); return m ? { name: m[1].trim() || 'ShiftLex', email: m[2].trim() } : { name: 'ShiftLex', email: from.trim() }; };

// How one e-mail is handed to the service: one HTTPS request, at most 10 seconds. The key travels only in a header.
export function transportFor(s: MailSettings): Transport | null {
  if (!s.provider) return null;
  const call = async (url: string, headers: Record<string, string>, body: unknown) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    if (res.ok) return;
    const answer = await res.json().catch(() => ({})) as { message?: string };
    throw new Error(`${s.provider} answered ${res.status}${answer.message ? `: ${answer.message}` : ''}`.slice(0, 280));
  };
  if (s.provider === 'resend') {
    return (m) => call('https://api.resend.com/emails', { Authorization: `Bearer ${s.key}` }, { from: s.from, to: [m.to], subject: m.subject, text: m.text });
  }
  return (m) => call('https://api.brevo.com/v3/smtp/email', { 'api-key': s.key }, { sender: sender(s.from), to: [{ email: m.to }], subject: m.subject, textContent: m.text });
}

// The whole e-mail. `count` = how many messages wait; `meantFor` = set when every e-mail goes to one trial address.
export function letter(firstName: string, count: number, site: string, meantFor?: string): Omit<Mail, 'to'> {
  const some = count === 1 ? '1 new message' : `${count} new messages`;
  return {
    subject: `ShiftLex: ${some} for you`,
    text: [
      `Hello ${firstName},`,
      '',
      `there ${count === 1 ? 'is' : 'are'} ${some} for you in ShiftLex.`,
      `Open your Inbox to read ${count === 1 ? 'it' : 'them'}: ${site}/inbox`,
      '',
      'This e-mail does not show the message itself: personal details stay inside ShiftLex.',
      'You get it because you have a login for ShiftLex at your workplace.',
      ...(meantFor ? ['', `(Trial setting: every ShiftLex e-mail goes to this address. This one was meant for ${meantFor}.)`] : []),
    ].join('\n'),
  };
}

// Sends what is due: one e-mail per person, however many messages wait for them. Called by the timer once a minute
// (src/lib/ticker.ts) and by /api/cron; must run as the system's own user. Returns one line per e-mail, for the log.
export async function sendDueMail(q: Query, transport?: Transport | null, settings: MailSettings = mailSettings()): Promise<string[]> {
  const send = transport === undefined ? transportFor(settings) : transport;
  if (!send) return [];                                    // e-mail is not set up: nothing goes out
  const due = await q<{ id: string; email: string; first_name: string }>('select id, email, first_name from mail_due()');
  const people = new Map<string, { firstName: string; ids: string[] }>();
  for (const d of due) people.set(d.email, { firstName: d.first_name, ids: [...(people.get(d.email)?.ids ?? []), d.id] });
  const done: string[] = [];
  for (const [email, p] of people) {
    const trial = settings.onlyTo !== null;
    let error: string | null = null;
    try {
      await send({ to: settings.onlyTo ?? email, ...letter(p.firstName, p.ids.length, settings.site, trial ? p.firstName : undefined) });
    } catch (e) {
      error = (e as Error).message || 'not sent';
    }
    await q('select mail_done($1::bigint[], $2)', [p.ids, error]);
    done.push(error ? `e-mail to ${p.firstName} failed (${error})` : `e-mail to ${p.firstName}${trial ? ' (trial address)' : ''}`);
  }
  return done;
}
