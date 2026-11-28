// Sets up real e-mail for ShiftLex on this computer:  npm run mail:setup
// It asks a few things, writes them into .env.local (which never goes to GitHub) and can send one test e-mail.
// The key you paste is not shown on the screen and is not written anywhere else.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FILE = '.env.local';
if (!existsSync(FILE)) { console.error('Run this in the "shiftlex" folder (the one with .env.local).'); process.exit(1); }

// Reading what is typed, one line at a time. In a terminal the script shows the characters itself, so for the key it
// can simply not show them. (Pasting works; Backspace works; Ctrl-C stops without changing anything.)
const stdin = process.stdin;
stdin.setEncoding('utf8');
const tty = Boolean(stdin.isTTY);
if (tty) stdin.setRawMode(true);
let pending = '', ended = false, wake = null;
stdin.on('data', (chunk) => { pending += chunk; wake?.(); });
stdin.on('end', () => { ended = true; wake?.(); });
const finish = () => { if (tty) stdin.setRawMode(false); stdin.pause(); };
const stop = (why) => { console.error(why); finish(); process.exit(1); };

async function ask(question, { secret = false } = {}) {
  process.stdout.write(question);
  let line = '';
  for (;;) {
    while (pending.length) {
      const ch = pending[0];
      pending = pending.slice(1);
      if (ch === '\u0003') { process.stdout.write('\n'); stop('Stopped. Nothing was changed.'); }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && pending[0] === '\n') pending = pending.slice(1);
        process.stdout.write('\n');
        return line.trim();
      }
      if (ch === '\u007f' || ch === '\b') { if (line) { line = line.slice(0, -1); if (tty) process.stdout.write('\b \b'); } continue; }
      if (ch < ' ') continue;
      line += ch;
      if (tty) process.stdout.write(secret ? '*' : ch);   // the key shows as stars, so you can see that the paste worked
    }
    if (ended) { process.stdout.write('\n'); return line.trim(); }
    await new Promise((resolve) => { wake = resolve; });
  }
}
const isAddress = (a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a);

console.log('\nShiftLex - e-mail setup\n');
console.log('Which e-mail service did you open an account at?');
console.log('  1  Resend  (resend.com)  - simplest; without a domain of your own it only sends to YOUR address');
console.log('  2  Brevo   (brevo.com)   - can send to anybody from a sender address you confirmed there');
console.log('  0  switch e-mail OFF again\n');
const choice = await ask('Type 1, 2 or 0 and press Enter: ');
const set = {};
if (choice === '0') {
  Object.assign(set, { MAIL_PROVIDER: null, MAIL_API_KEY: null, MAIL_FROM: null, MAIL_ONLY_TO: null });
} else if (choice === '1' || choice === '2') {
  set.MAIL_PROVIDER = choice === '1' ? 'resend' : 'brevo';
  set.MAIL_API_KEY = await ask('Paste the API key ONCE (it shows as stars) and press Enter: ', { secret: true });
  if (set.MAIL_API_KEY.length < 12 || /\s/.test(set.MAIL_API_KEY)) stop('That does not look like a key. Nothing was changed.');
  // a key pasted twice in a row looks like one long key: catch it here, before it is saved
  const half = set.MAIL_API_KEY.length / 2;
  if (Number.isInteger(half) && set.MAIL_API_KEY.slice(0, half) === set.MAIL_API_KEY.slice(half)) stop('The key was pasted twice. Run this again and paste it only once. Nothing was changed.');
  if (choice === '1' && !set.MAIL_API_KEY.startsWith('re_')) stop('A Resend key starts with re_ . Copy it again from Resend. Nothing was changed.');
  if (choice === '1' && set.MAIL_API_KEY.indexOf('re_', 3) !== -1) stop('The key was pasted twice. Run this again and paste it only once. Nothing was changed.');
  console.log(`Key received (${set.MAIL_API_KEY.length} characters).`);
  if (choice === '1') {
    set.MAIL_FROM = 'ShiftLex <onboarding@resend.dev>';
    console.log('Sender: ShiftLex <onboarding@resend.dev> (the trial sender of Resend).');
    set.MAIL_ONLY_TO = await ask('Now TYPE your own e-mail address (the one of your Resend account; not the key). Every e-mail goes there for now: ');
    if (set.MAIL_ONLY_TO.startsWith('re_')) stop('That was the key again, not your address. Make a new key in Resend (this one was on the screen), then run this again. Nothing was changed.');
    if (!isAddress(set.MAIL_ONLY_TO)) stop('That is not an e-mail address. Nothing was changed.');
  } else {
    const from = await ask('The sender address you confirmed at Brevo: ');
    if (!isAddress(from)) stop('That is not an e-mail address. Nothing was changed.');
    set.MAIL_FROM = `ShiftLex <${from}>`;
    set.MAIL_ONLY_TO = (await ask('Send every e-mail to ONE address for now (safer while you try it)? Type that address, or just press Enter to send to the real people: ')) || null;
    if (set.MAIL_ONLY_TO !== null && !isAddress(set.MAIL_ONLY_TO)) stop('That is not an e-mail address. Nothing was changed.');
  }
  set.SITE_URL = (await ask('Where do people open ShiftLex? Just press Enter for http://localhost:3000: ')) || 'http://localhost:3000';
} else {
  stop('Nothing was changed.');
}

// write: replace the lines that exist, add the others, remove what was switched off
let lines = readFileSync(FILE, 'utf8').split(/\r?\n/);
for (const [name, value] of Object.entries(set)) {
  lines = lines.filter((l) => !l.startsWith(name + '='));
  if (value !== null) lines.push(`${name}=${value}`);
}
writeFileSync(FILE, lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n'));
console.log(choice === '0' ? '\nDone: e-mail is switched off. Messages stay in the Inbox only.' : '\nSaved in .env.local (only on this computer).');

if (choice !== '0') {
  const to = set.MAIL_ONLY_TO ?? await ask('Send one test e-mail to which address? ');
  if (isAddress(to) && (await ask(`Send one test e-mail to ${to} now? Type y and press Enter (anything else = no): `)).toLowerCase().startsWith('y')) {
    const text = 'This is a test from ShiftLex.\nIf you can read it, e-mail works. From now on ShiftLex tells people by e-mail when a message is waiting for them.';
    const [url, headers, body] = set.MAIL_PROVIDER === 'resend'
      ? ['https://api.resend.com/emails', { Authorization: `Bearer ${set.MAIL_API_KEY}` }, { from: set.MAIL_FROM, to: [to], subject: 'ShiftLex: test e-mail', text }]
      : ['https://api.brevo.com/v3/smtp/email', { 'api-key': set.MAIL_API_KEY }, { sender: { name: 'ShiftLex', email: /<([^>]+)>/.exec(set.MAIL_FROM)[1] }, to: [{ email: to }], subject: 'ShiftLex: test e-mail', textContent: text }];
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
      const answer = await res.json().catch(() => ({}));
      console.log(res.ok ? 'The service accepted the test e-mail. Look in your mailbox (also in Spam).' : `The service refused it (${res.status}): ${answer.message ?? 'no reason given'}`);
    } catch (e) {
      console.log(`Could not reach the service: ${e.message}`);
    }
  }
  console.log('\nThe website reads these settings when it starts: restart it once. E-mails go out only on the real date, never in demo mode.');
}
finish();
