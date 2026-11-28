# ShiftLex · setup (no coding)

Everything runs on this computer: **PostgreSQL 18** (open-source database) + the website (Next.js). Nothing is in the cloud yet.

Already done on this PC (1 Nov 2026): Node.js 26 and PostgreSQL 18 are installed, PostgreSQL runs as a Windows service (starts with the computer), `.env.local` holds the two database logins, and the demo database is loaded.

## How we work now (since 12 Nov 2026)

We work on this computer only (http://localhost:3000). Tested work is pushed to GitHub, but the public site
(shiftlex.netlify.app) is **not** updated: every commit message carries `[skip netlify]`, which tells Netlify to skip it.
The public site stays as it was on 12 Nov until we decide to deploy again; the first push without that mark deploys everything.

## Real date or demo mode

ShiftLex has one clock, kept in the database, and two ways to run it. The switch is on the **Schedule** page (the clock bar
under the title); a manager or the general manager can press it, and it applies to everybody.

| Mode | The clock bar shows | What it is for |
|---|---|---|
| **Real date** (on this computer since 16 Nov 2026) | "Today: Mon 16 Nov 00:07 · the real date and time in Lithuania" | Planning real weeks. The schedule, the worker's page, the overview and Month end open on the current week / month; past days cannot be changed |
| **Demo mode** | "Demo clock: Wed 28 Oct 08:00" and the +30 min … +1 day buttons | Presenting the thesis stories. The clock is frozen on the demo day and moves only with the buttons, so the stories run the same every time |

**Use the real date** / **Switch to demo mode** change between them; the demo clock's position is remembered.
All the "Check" tables below are written for **demo mode** (`npm run db:reset` also starts in demo mode).
On the real date the website's own server checks once a minute what is due after a sick report (reminder after 30 min, automatic offer after 1 h, general manager after 6 h, evening-before alert, expired offers). When it starts, the terminal shows "✓ Escalation timer: checks every 60 s (real date)"; later it only writes a line when it did something ("✓ Automatic: …"). It works while the website is running; in demo mode it is paused and the clock buttons do the same job. On Netlify there is no such server: there a scheduler has to call `/api/cron` (not set up yet).

## How the site explains itself (16 Nov 2026)

The screens use everyday words, and every text a manager reads lives in one of three files, so it is easy to review:

| File | What is in it |
|---|---|
| `src/lib/rules/messages.ts` | For every Labour Code rule three plain texts: **what happened**, **why it matters** (the law in one everyday sentence), **what to do**. The rule id and article are one small grey line under them |
| `src/lib/words.ts` | The glossary. The screen never says the technical word: published → **sent to workers**, cover → **replacement**, open shift → **nobody on this shift yet**, accounting period → **month**, NP-SD2 → **sick-leave notice to Sodra (NP-SD2)**, 2× → **double pay (2×)**, rest day → **day off**. Messages saved earlier (inbox, timelines) are put into the same words when they are shown |
| `src/lib/help.ts` | The 2–3 sentences behind every **?** icon, and the three cards a person sees on their first visit (closed with "Got it", remembered by the browser) |

So some labels in the "Check" tables below now read differently on the screen. The old label → what the screen says:
"Publish week 45" → **Send week 45 to workers** · "Published …" → **Sent to workers …** · "Draft · not published" → **Draft · not sent to workers yet** ·
"Not generated" → **Empty week** · "All shifts covered" → **Every shift has someone** · "Find cover" → **Find replacement** · "open shift" → **nobody yet** ·
"✓ Every worker passes R1–R8 …" → **✓ No warnings this week — the schedule follows all rules.** · a red "R2 60 h planned in 7 days …" line → a card
**Too many hours in 7 days** with the law, the person and the hours, "What to do", and "Rule R2 · Labour Code Art. 115(3)" in grey · "OK · all rules pass" → **OK · follows all rules** ·
"rest" → **day off** · "2×" → **double pay (2×)** · "starts week 1 / 2" → **long week in odd weeks / in even weeks**.

## Start the website

In VS Code: **File → Open Folder** → the `shiftlex` folder → **Terminal → New Terminal**, then:

```
npm run dev
```

Open **http://localhost:3000** → the Log in page. Click a demo account (password for all: `demo-demo`). Stop with **Ctrl + C**.

If PowerShell answers "running scripts is disabled on this system", type `npm.cmd run dev` instead (same thing, no setting changed).

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the website in development mode (webpack): every code change shows at once, but a browser add-on that marks form fields (for example a password manager) makes a red "hydration" message appear |
| `npm run build`, then `npm start` | The website as it runs online ("finished mode", used locally since 28 Nov 2026 and for the defence): no red messages, no "N" button, faster. After a code change run `npm run build` again and restart |
| `npm test` | Runs all automatic tests (255): work patterns, rules engine, the plain-language rule texts and glossary, security, sign-up and the wall between restaurant groups, logins made by a manager and one's own password, both step 4 stories, the timesheet, the month-end close, the patterns in the database, the clock switch, publishing, the escalation timer, archiving with Undo, busy days and leave early / come late. They pass in both clock modes. All should be green on a clean demo. The story tests need the demo days around 28 Oct 2026 as the migrations make them: if you generated other October weeks or left an offer unanswered in demo mode, a few of them fail although the website is fine (the tests undo everything they do themselves) |
| `npm run db:update` | Applies new database changes and **keeps your data**. Use it after a change that touches the database |
| `npm run db:reset` | **Wipes** the database and loads the demo again (week 44, nobody sick yet, demo clock Wed 28 Oct 08:00), then any private files in `local/` |
| `npm run db:reset:demo` | The same, but without the private files in `local/`: the demo exactly as it is online |

## Private data (the `local/` folder)

Anything real that people have **not** agreed to publish goes in `local/*.sql`: the folder is **git-ignored**, so it stays on this computer only. `npm run db:reset` loads those files after the demo data. It is empty today.

Branch A (**Molas Grill LT**) shows the real first names of its staff: the restaurant and the people agreed (12 Nov 2026), and the names are part of the demo data (migration `20261112120000_branch_a_names`). Branches B and C, all surnames, phone numbers, company names (UAB Demo Kitchen A / B / C) and codes are fictional, and every demo login is a `@demo.shiftlex.lt` address.

## On a new computer

1. Install **Node.js LTS** (https://nodejs.org) and **PostgreSQL** (https://www.postgresql.org/download/windows/ — remember the password you give the `postgres` user).
2. Copy `.env.example` → `.env.local`; put the `postgres` password in `PG_ADMIN_URL` and make up a password for `DATABASE_URL`.
3. `npm install` → `npm run db:reset` → `npm run dev`.

To look inside the database: open **pgAdmin 4** (installed with PostgreSQL) → Servers → PostgreSQL 18 → password = the admin password in `.env.local` (`PG_ADMIN_URL`, between `postgres:` and `@`) → Databases → shiftlex → Schemas → public → Tables.

## Check: sign-up (a new restaurant starts by itself)

Since 19 Nov 2026 the owner of any restaurant can sign up. Every sign-up is its own **group** (one or more restaurants).
The demo restaurants A, B and C are one group, the "Demo restaurant group". No group can see or change anything of another.

| Click | You should see |
|---|---|
| Log out → **Log in** page → **Sign up your restaurant** (also on the home page) | The form: name of the restaurant, company (if you want), your name, e-mail, password |
| A password of 9 characters | The browser asks for at least 10 |
| The e-mail `roberta@demo.shiftlex.lt`, any 10-character password → **Create my restaurant** | "This e-mail address already has an account. Log in instead." What you typed stays, except the password |
| A new e-mail (for a test: `owner@test.example`) → **Create my restaurant** | The schedule of the new restaurant with the box "Getting started" (since 25 Nov 2026; before: "Welcome. Four steps and your first week is planned"): stations → work pattern → workers → fill the week |
| The top menu | Your name · General manager. No "Switch to demo mode" (only the demo group has the demo clock) |
| **Staff** → Stations → code `GR`, name `Grill` → **Add** | "Station Grill (GR) added." The zone is **A-GR**: the new restaurant is branch A of its own group, although the demo also has an A |
| **Patterns** → **Copy to …** under an example | The pattern is copied into the new restaurant and checked |
| **All branches** → **+ Add a restaurant** → a name → **Add restaurant** | "… was added as branch B." The group now has two restaurants; the tabs Branch A / Branch B appear |
| **Inbox**, **Month end**, **All branches** | Only the new restaurant. Nothing of the demo group: no names, no messages, no documents |
| Log in as **Lina** (General manager of the demo group) → **All branches** | The three demo restaurants only. The new one is not there |

Six sign-ups from one connection within an hour: the sixth is stopped ("Too many sign-ups from this connection").
The test restaurant stays in the database (nobody deletes); `npm run db:reset` gives the clean demo again.

## Check: logins for your own people (one-time password, own password)

Since 19 Nov 2026 a manager makes a login for a worker, and a general manager for a branch manager. The person gets a
**one-time password** from the manager and chooses their own password at the first login. Nobody can read a password
afterwards, not even the manager: the database keeps only a bcrypt hash.

| Click | You should see |
|---|---|
| A manager → **Staff** → click a person → **Login** tab (since 25 Nov 2026; before, a column of the table) | People of the demonstration: "Demonstration login". A worker you added yourself: "No login" |
| In the row of a worker you added: **Create login** → their e-mail address → **Create login** | A box "Login for …" with the e-mail, a one-time password such as `K7MQ-4XTP-9RWD` and the day until it works (7 days). It is shown only now |
| **I have passed it on** | The row says "Has not logged in yet · one-time password works until …" |
| Log out → log in with that e-mail and the one-time password (small letters also work) | "Welcome, …. Choose your own password". Every other page sends you back here |
| Two different new passwords, or fewer than 10 characters | A sentence that says what is wrong; nothing is saved |
| A new password of 10 or more characters, twice → **Save my password and go on** | "My week" of that worker. The one-time password no longer works |
| Top right → **Password** | "Change your password": the password now, the new one twice. Afterwards the other phones and computers of that person are logged out |
| As one of the demo people → **Password** | An explanation: the logins of the demonstration keep their password |
| The manager → Staff → **Manage** in that row → **New one-time password** | A new box. The person's old password stops working and they are logged out everywhere |
| **Manage** → a new address in "new e-mail address" → **Change e-mail** | The same box with the new address and a new one-time password. The old address no longer logs in, and the person is logged out everywhere |
| **Manage** → **Switch off** | "Switched off". Logging in with the right password says "This login is switched off. Please ask your manager." **Switch on** undoes it |
| **Archive** that worker with today as the last working day | They can still log in today. From tomorrow their login says it is switched off (Undo brings it back) |
| Five wrong passwords for one e-mail address | "Too many wrong tries. Please wait 15 minutes and try again." |
| General manager → **Staff** → box **Manager of this restaurant** → **+ Add a manager** | The same box with a one-time password, for a manager who sees only this restaurant |

Not in this version: the general manager's own forgotten password cannot be reset (there is no e-mail yet), and the
e-mail address of a login is not checked by a message to it.

## Check: real e-mail ("a message is waiting for you")

Since 20 Nov 2026 ShiftLex can send real e-mail. Whenever a message is put into the Inbox of a person who has a login
of their own, one e-mail is put on a waiting list; the website's timer sends the list once a minute. The e-mail says
only "there is 1 new message for you in ShiftLex" with a link to the Inbox. It never shows the message, so a sick
report or a request does not leave ShiftLex, and the e-mail service only sees an address and a first name.

**Switched off until you set it up.** Without a service and a key nothing is sent; the list waits, and what is older
than a day lapses.

| Do | You should see |
|---|---|
| Open an account at an e-mail service: **Resend** (resend.com, simplest) or **Brevo** (brevo.com), and make an **API key** there | A long key, at Resend it starts with `re_` |
| In the Terminal, in the `shiftlex` folder: `npm.cmd run mail:setup` | Four questions: which service, the key (it stays invisible while you paste), the address that gets the e-mails for now, where people open ShiftLex |
| Answer **y** to "Send one test e-mail" | "The service accepted the test e-mail." and the e-mail in your mailbox (look in Spam too) |
| **Schedule** → *Switch to real time* (no e-mail is ever made in demo mode) | The clock bar shows the real date |
| Do something that tells a person with a login of their own, for example approve their request | General manager → **Inbox** → the list **E-mails**: "to …" and "waiting", a minute later "sent …" |
| `npm.cmd run mail:setup` → **0** | E-mail is switched off again |

- **Trial address** (`MAIL_ONLY_TO`): every e-mail goes to this one address and says whom it was meant for. Resend needs
  it as long as no domain of your own is confirmed there: it only sends to the address of your own account.
- **Who gets none:** the logins of the demonstration (`…@demo.shiftlex.lt`), a login that is switched off, a worker who
  has left. At night (22:00–08:00) an e-mail waits until 08:00 unless it is urgent.
- **If the service does not answer:** the e-mail is tried three times, the Inbox list shows why it failed, and the
  reminders and offers of the timer go on regardless.
- The settings are five lines in `.env.local` (never in git): `MAIL_PROVIDER`, `MAIL_API_KEY`, `MAIL_FROM`,
  `MAIL_ONLY_TO`, `SITE_URL`. Online (Netlify) the same five go into the site's environment variables.
- Code: `src/lib/mail.ts` (the e-mail text, the two services, `sendDueMail`), the waiting list in migration
  `20261120020000_email_queue` (`notify`, `mail_due`, `mail_done`), `scripts/mail-setup.mjs`, tests in `src/lib/mail.test.ts` (9).

## Check: step 1 (logins and roles)

| Click | You should see |
|---|---|
| Eglė S. (Worker) | "My week": 50 h this week — Mon 26, Tue 27, Fri 30, Sat 31 and Sun 1 Nov (double pay, a public holiday), nothing about anyone else |
| Roberta (Manager B) | Branch B schedule, 9 stations, 18 workers, "All shifts covered" |
| Jovita (Manager A) | Branch A (Molas Grill LT) schedule only (even typing `?branch=B` in the address shows A) |
| Lina (General manager) | All branches: 3 cards, all covered; tabs A/B/C on the schedule |
| As Roberta, type `localhost:3000/branches` | Sent back to the schedule — managers cannot open the group page |
| As Eglė, type `localhost:3000/schedule` | Sent back to My week |

## Check: step 2 (staff, generate, publish)

| Click | You should see |
|---|---|
| Roberta → **Schedule** | Week 44, green "Published 19 Oct" badge, no buttons (a published week is locked) |
| **Week 45 →** | "Not generated", empty grid |
| **Generate from patterns** | "Week 45 generated from the work patterns: 63 new shifts" (9 stations × 7 days). Jonas has his long week (Mon, Tue, Fri, Sat, Sun), Eglė her short one (Wed, Thu); Mon 2 Nov shows 2× (holiday) |
| **Publish week 45** | Green "Published …" badge; the message says it is less than 7 days ahead (Art. 115(2)) |
| **Staff** → Add a worker "Marta K.", station "No station (reserve)" | "Added Marta K. with code B-019"; on the schedule she is under "Not on a station yet" |
| Add another with station Grill, pattern "Long / short week", the same place in the pattern as Jonas | "Added … Generate the next week to give them shifts." She now works the same days as Jonas |
| Svetlana P. in the list | Red badge "permit 2026-11-05 · … d left" (non-EU, under 1 month) |
| **Archive** next to Marta K. | A dialog: "Archive Marta K. B-019?", **Last working day** (today), three points in plain words (later shifts are removed · Sodra gets a 2-SD notice · past hours stay and the code is never used again), **Cancel** / **Yes, archive Marta K.** |
| **Yes, archive Marta K.** | A green bar "Marta K. archived · last day … · **Undo**" for 10 seconds (× closes it). Under the table: **Show archived (1)** → Marta with her last day and "Tell Sodra the job has ended (2-SD notice) by …" + **Mark as sent** |
| **Undo** on the green bar (or archive again and let it pass) | "Marta K. (B-019) is back on the team. … shifts were put back." |
| Archive her again, then add another worker | The new one gets **B-020**, never B-019 again |

Afterwards run `npm run db:reset` to get the clean demo back.

## Check: work patterns (every restaurant draws its own schedule)

A **work pattern** is a cycle of 1–6 weeks; each day is a rest day or a shift with its own times. Every worker gets a
pattern and the week of the cycle they start in — a pair shares one pattern, one person in week 1, the partner in week 2.
All three restaurants of the demo use **Long / short week** (week 1 Mon, Tue, Fri, Sat, Sun; week 2 Wed, Thu; 10:00–22:00) with
unpaid breaks of 1 h over 5 h and 2 h over 10 h, so a 12-hour shift counts 10 hours. Restaurant A is closed on public
holidays; B and C are open and pay double. (Since 20 Nov 2026; before that B and C used a "4/3 rotation", which is kept, archived.)

| Click | You should see |
|---|---|
| **Jovita** → **Patterns** (top menu) | Branch settings (unpaid breaks "1 h unpaid over 5 h, 2 h over 10 h", closed on public holidays ticked), "Long / short week" with 18 workers, and 7 examples to copy |
| Look at "Long / short week" | Week 1 is 50 h, week 2 20 h: "✓ Legal for one person following it" |
| Unpaid breaks → "No unpaid breaks" → **Save** | Red **R2** "60 h planned in 7 days" — 5 × 12 h with no unpaid break is over the 52 h limit. Choose "1 h unpaid over 5 h, 2 h over 10 h" again and **Save**: legal again |
| **Copy to Molas Grill LT** under an example → **Edit** it → change a day → **Save pattern** | The copy is checked at once (e.g. 08:00–23:00 → R1 13 h shift, R6 only 10 h rest) |
| **Archive** "Long / short week" | Refused: "18 worker(s) still follow this pattern" (archive the copy instead: it works) |
| **Staff** | Each worker shows "Long / short week · starts week 1/2"; **Change** has station, pattern and start week |
| **Schedule** → **Week 45 →** → **Generate week 45** | 54 shifts (9 stations × 6 days). Above the grid one line says the shift rule for all of them: "Every shift 10:00–22:00 · 2 h unpaid break · 10 paid hours"; the cells show only the time. Each name has a chip "long week · 40 h" or "short week · 20 h". Mon 2 Nov says "Closed · All Souls’ Day (Vėlinės)" and has nobody |
| The warnings | "✓ No warnings this week". The check also looks across the weeks: Fri 30 Oct to Thu 5 Nov is 50 h for the people who go from a long week into a short one |
| Click a **day off** cell | "Add a shift by hand". 10:00–22:00 for a person in the long week is refused (R2, more than 52 h in 7 days); 10:00–12:00 is added ("All rules pass") |
| Click a shift | "Change a shift": **Save new times** (checked again), **Make it a leave day**, **Remove this shift** (kept in the history) — or move it to someone |
| Remove one | "Too few people planned … Grill A-GR (needs 1): Tue 3 0/1" |
| Click a **leave** cell | "Take the leave away (back to a rest day)" |

`npm run db:reset` afterwards (or tell the chat to put the test back).

## Check: busy days (more people needed than usual)

A **busy day** is a day when the restaurant expects more guests (a big booking, a festival), so some stations need more
people than usual. There is no "usual busy weekday": a day that is not marked needs each station's normal number
(1, unless you changed it under Stations on the Staff page).

| Click | You should see |
|---|---|
| **Schedule** → a week that is still ahead → **+ Busy day** (or click a day's name at the top of the grid) | The form "Busy day · Fri … – Sun …": first and last busy day, one number per station ("normally 1"), a note |
| Grill **2**, Bar **3**, note "Company party, 60 guests" → **Save busy days** | "Busy days saved: Fri … – Sun … · Grill 2, Bar 3." An amber line "Busy days this week" with **Change**; the three day names turn amber with "BUSY DAY" |
| **Generate** the week | The red box "Too few people planned" lists those days, e.g. "Grill: Fri 27 1 of 2 (busy day)". Click a **day off** of the partner to add the extra shift (it is checked against the law) |
| Open the form for another weekend → **Copy from last busy day (…)** | The numbers and the note are filled in from the last busy day; the dates you typed stay |
| Open a saved busy day → **Back to normal days** | "…: back to the normal number of people." (the rows are kept in the database, nobody deletes) |
| Any **Monday** (demo mode: move the clock to a Monday) → a branch manager's **Inbox** | "Busy weekend coming? Set it now, so you can send the schedule to workers 7 days ahead" — the link opens next week's schedule on the busy-day form for Friday to Sunday. Sent once per Monday to each branch manager, not to the general manager |

## Check: leave early / come late (a split shift)

A worker asks to work only part of a shift; the manager says yes or no; someone else takes over the remaining hours.
Do this in **demo mode** (Schedule → *Switch to demo mode*: pretend today is Wed 28 Oct), where Eglė works Friday 30 Oct, 10:00–22:00.

| Click | You should see |
|---|---|
| **Eglė S.** → **Requests** → **Leave early or come late** → Friday 30, "I need to leave at" 17:00, "Don’t pay me for them" | The summary "You’ll work 10:00–17:00 on Friday, 6 hours instead of 10. The last 5 hours need someone else — your manager will arrange it. You don’t need to find anyone." |
| **Send request** | "Sent to Roberta. You’ll get an answer here." Friday shows "You asked to leave at 17:00 · waiting for an answer" |
| **Roberta** → **Schedule** → the **Requests** panel | "Eglė wants to leave at 17:00 on Fri 30 Oct. They chose: don’t pay the missing 4 hours. Jonas can take 17:00–22:00 (their rest day, so double pay)." with **Approve — Jonas takes over**, **Approve — nobody takes over** (grey: the grill would be empty), **Say no**, and under it in grey "Why Jonas? Works at the grill too, free that evening, and within the law’s hours." |
| **Approve — Jonas takes over** | "Done. Eglė leaves at 17:00, Jonas takes over. Both have been told." On the grid the grill gets a row **Who’s on grill**: Friday's cell is split "Eglė 10–17 | 17–22 nobody yet" |
| **Jonas P.** → the offer card | "Can you do Friday 30 October, 17:00–22:00, at the grill? 5 hours. It’s your rest day, so double pay." (For a shift in another restaurant of the group the card also names that restaurant) **Accept / Decline**, "No reason needed." |
| **Accept** | Jonas's Friday: "17:00–22:00 · 5 h · double pay · you take over from Eglė". Eglė's Friday: "10:00–17:00 · 6 h · you leave early, Jonas takes over at 17:00" |
| **Roberta** → **Schedule** | The row "Who’s on grill": Friday's cell is split, left "Eglė 10–17", right in green "Jonas 2× 17–22". Eglė's own row says only "leaves early 17:00", Jonas's "takes over 17:00" (hover for the hours) |
| **Month end** → October | Eglė: Missing hours "4 unpaid" (10 paid hours became 6: the shorter shift has a 1-hour break, not 2); Jonas: 5 double-pay hours. Nobody had to do anything |
| The same with "I’ll work them another day this month" | Both get the Inbox message "… still owes 4 hours this month — pick a day."; the manager's opens a small form that adds the extra shift |

Afterwards **Switch to real time**. (In the demo data the first suggestion is Jonas, the other grill worker; Lukas works his own station that Friday.)

## Check: step 3 (Labour Code rules engine)

| Click | You should see |
|---|---|
| Roberta → **Schedule** (week 44) | Green line "✓ No warnings this week — the schedule follows all rules." |
| Click **Laima V.'s Thursday 29** cell | Panel "Change a shift · Laima V. · Thu 29 · 10:00–22:00 B-FR", and under "Or move it to someone else" every worker with the result of the rules check, same station first |
| Look at **Paulius D.** | Red: "Too many hours in 7 days. 60 hours planned from Mon 26 to Sun 1 Nov. The limit is 52. Rule R2 · Labour Code Art. 115(3)" — and no Move button (he is in his long week) |
| Jonas P. | Red: "Two shifts at the same time … Already working at that time on Thu 29" (R8). Had he reported sick (step 4), he would show "sick or on leave — not offered" |
| Type a reason, click **Swap: Laima V. works Paulius D.’s Fri 30** | "Swap saved … All rules pass" + the amber short-notice warning (R12: Thursday is 1 working day away, so the worker has to agree). The grid stays green; Paulius works Thu, Laima Fri |
| Week 45 → Generate → Publish | Amber "Warnings this week · R12 … announced 1 days ahead, at least 7" |

`npm run db:reset` afterwards to start the demo again.

## Check: step 4 (sick report → cover offer → escalation → lending)

`npm run db:reset` first. The **demo clock** (top of the schedule) starts at Wed 28 Oct 08:00; its buttons move time forward and run the escalation timers.

**Story 1 — Jonas → Eglė (branch B)**

| Click | You should see |
|---|---|
| Log in as **Jonas P.** (story workers, bottom of the login page) → Thu 29 → **I am sick** → **Yes, I am sick** | "Reported sick…". Thursday shows *sick*. No approval needed |
| Log out → **Roberta** → **Inbox (1)** | "Sick: Jonas P. (B-001) · Thu 29 Oct" + the same as SMS (test mode, below) |
| Click it | Schedule with **Find cover**: 1 Eglė S. (pair partner), 2 Lukas M. (trained for grill), then the grill cooks of restaurants A and C who are off on Thursday (they need their own manager's approval) — each "OK · all rules pass"; the two who work that Thursday are red (R8, already working). Sodra NP-SD2 due Thu 5 Nov |
| Do nothing: demo clock **+30 min** | "Automatic: reminder for B-GR Thu 29" (SMS to Roberta) |
| **+30 min** again (09:00) | "Automatic: Offer sent to Eglė S. (B-002)". "While you were away" lists the automatic steps |
| Log out → **Eglė S.** (a phone-sized window works well) | Offer card "Can you work Thursday 29 October, 10:00–22:00, at the grill?" · double pay (2×) · reply by 11:00 today, consent text, **Accept / Decline** |
| **Accept** | "The shift is yours, paid 2×". Thursday shows *B-GR · cover* |
| Log out → **Roberta** → the grill on Thursday | Covered by Eglė at 2×; timeline: reported sick → reminder → auto-offer → accepted |

**Story 2 — branch C lends Paulius from B**

| Click | You should see |
|---|---|
| **Eimantas K.** → Thu 29 → I am sick → Yes | Reported |
| **Povilas** → Find cover on the fryer → **Offer to Rita S.** | Offer sent; the panel stays open |
| **Rita S.** → **Decline** | "Declined … never counted against you" |
| **Povilas** → Find cover | Rita "declined"; automatic: "No more candidates in branch C … choose someone from another branch". **Ask Manager B to lend** next to Paulius D. |
| Click it → log out → **Roberta** | Blue box "Lending requests for your people" → **Approve** |
| **Paulius D.** → **Accept** | Thursday: "C-FR · lent · 2×" |
| **Povilas** → Schedule | Fryer row "Paulius D. (lent) B-004" on Thursday at 2× (the hours go on the B → C act in step 5) |

**Also try:** +6 h with an open shift → "GM told"; Lina (general manager) → Inbox shows the escalation and the **SMS log of everyone** (quiet hours: SMS after 22:00 wait until 08:00 unless it is cover for today/tomorrow).

## Check: step 5, part 1 (month end: "October closes and the Excel opens")

For the full picture do the two step 4 stories first (Jonas → Eglė, and branch C borrowing Paulius). Then:

| Click | You should see |
|---|---|
| **Roberta** → **Month end** (top menu) | October 2026, one line per worker: hours 1×, hours 2×, lent hours, sick days (employer / Sodra), total, average per week. Jonas: 10 h + 1 sick day (employer). Eglė: 40 h + 10 h at 2×. Paulius: 40 h + 10 lent → C |
| Below the table | "Sick days · NP-SD2 for Sodra": Jonas, Thu 29, notice due Thu 5 Nov. "Lending between companies": Paulius, 10 h at 2× in C-FR |
| The Close box | "Can be closed from Sat 31, the last day of the month. Today is Wed 28." The Close button is grey |
| **Demo clock +1 day** three times | "Clock is now Sat 31 Oct 08:00." The Close button turns green |
| **Close October 2026** | "October 2026 · Branch B is closed. 4 documents were made and sent to accountant@demo.shiftlex.lt (test mode…)". Badge "Closed 31 Oct · Roberta" |
| **Download** next to "Payroll hours by type (Excel)" | An .xlsx file. It opens in Excel: sheet *Valandos* (hours by type, totals as formulas), *NP-SD2*, *Paskolintos valandos*, *Info*. No money anywhere |
| **Download** the timesheet, the NP-SD2 list, the hours act | Three PDFs in Lithuanian (žiniaraštis; NP-SD2 pranešimų sąrašas; suteiktų darbo valandų perdavimo aktas Nr. B-C-2026-10). The first two have signature lines; the act shows the managers' confirmations instead (see below) |
| **Schedule** → move or change an October shift (from 31 Oct on) → back to **Month end** | Amber box "Corrections after closing (1)" with what changed and who did it. The stored documents stay as they were |
| **Povilas** (Manager C) → **Month end** | His own (open) October, and in the box "Hours acts between the companies" the act B-C-2026-10 with **Confirm for branch C**. He cannot open branch B's timesheet |
| **Lina** (General manager) → **Inbox** | "October 2026 · Branch B closed". On Month end she can open A, B and C |

**The hours act between two companies (since 20 Nov 2026).** When a worker of one restaurant works in another, the
hours go on one act per pair of companies and month, numbered `B-C-2026-10`. It is made when the lending restaurant
closes the month; its lines are fixed then. Both managers confirm it in ShiftLex.

| Click | You should see |
|---|---|
| (after the two step 4 stories and closing October as Roberta) **Month end** → October | In the documents list: "Hours act B-C-2026-10: the paper between the two companies · 10 h lent to Branch C · waiting for Manager B and Manager C". Below: the box **Hours acts between the companies** with **Confirm for branch B** and **Open the PDF** |
| **Open the PDF** | "SUTEIKTŲ DARBO VALANDŲ PERDAVIMO AKTAS · Nr. B-C-2026-10": one line (2026-10-29, Paulius D., B-004, C-FR, 10:00, 22:00, 10 hours, 2×, DK 144 str., accepted 2026-10-28 08:00), the total, and under "Patvirtinimai" who has confirmed |
| **Confirm for branch B** | "Confirmed. The act is now waiting for Manager C." The line shows "confirmed by Roberta" with the time |
| **Povilas** → **Inbox** → "Hours act B-C-2026-10 …" | His Month end page with the same act and **Confirm for branch C** |
| **Confirm for branch C** | "Confirmed. Both restaurants have now confirmed this act." The PDF now names both managers and the two times |
| **Lina** → **All branches** → the box **Hours acts between the companies** | Every act of the group with its state; she can confirm in place of a manager, and gets an Inbox message when an act is complete |
| **Jovita** (Manager A), or any worker | No acts: only the two restaurants of an act and the general manager see it |

The act is made by the same PDF code as the timesheet (`lendingActPdf` in `src/lib/documents.ts`, drawn with pdf-lib);
there is no HTML template. The record is the table `lending_acts` (migration `20261120030000_lending_acts`), the
confirmation the function `confirm_act`, the pages use `src/components/ActsList.tsx`, the PDF comes from `/acts/<id>`.

**Print / save as PDF (since 20 Nov 2026).** The hours act and the month-end timesheet also open as a sheet of paper in
the browser, with one button that opens the browser's own print window.

| Do this | You should see |
|---|---|
| **Month end** → next to an act: **Print / save as PDF** | The act as a white sheet: centred title, Times New Roman, a table with borders, "Patvirtinimai" below it. Above the sheet: "← Back to Month end" and the green button |
| the green button **Print / save as PDF** | The browser's print window. Destination "Save as PDF" gives a file: one A4 page lying on its side, without the menu, the buttons, the page address or the date |
| **Month end** → **Print the timesheet / save as PDF** (top right) | "DARBO LAIKO APSKAITOS ŽINIARAŠTIS" with one line per worker, totals and two signature lines. A closed month shows the hours as they were closed; an open month says "Juodraštis" (draft) |

The two pages are `src/app/acts/[id]/print` and `src/app/month/print`; the paper rules (A4, 12 pt, borders, what is
hidden on paper) are in one place, `src/components/PrintSheet.tsx`, and the button is `src/components/PrintButton.tsx`.
The same people may open them as the act and the Month end page themselves. Checked on 20 Nov 2026 by letting Chrome
print the three pages to PDF: one A4 page each. Other browsers were not tried.

Still to come in step 5: requests with PDF, the deadlines list, the document vault.

## Check: the worker's page opens on the next shift (20 Nov 2026)

The worker's page (**My week**) is made for a phone. It opens with one big green card, then the week.

| Do this | You should see |
|---|---|
| Log in as **Eglė** (worker) | The card **Your next shift** with the day in big letters, then the hours and the station ("Fri 30 Oct", "10:00–22:00 · Grill"). On a working day before the shift it says "Your shift today", during the shift "You are at work now" |
| Log in as **Roberta** → **Schedule** → week 44 (already sent to workers) → change the hours of one of Eglė's coming shifts, then log in as Eglė again | A yellow label on the card and on that day: **Changed by Roberta on 28 Oct** |
| As Roberta, remove one of Eglė's coming shifts in week 44; back as Eglė | That day says "Day off" with the yellow label "Changed by Roberta on … · you are not planned on this day any more" |
| A week that was NOT sent to workers yet, changed by the manager | No label: a draft may change freely |

How it works: the database itself notes who changed a shift and when (trigger `mark_shift_change`, migration
`20261120040000_shift_changes`, the 22nd), but only for a manager's or general manager's own change in a week that was
already sent, and only when the person, the day, the hours, the station or the kind of day changed. What a worker does
herself (reporting sick, accepting an offer) is not marked. A shift that was taken away is not the worker's any more,
so she cannot read it; the function `my_removed_days` tells her only the day, the time and the manager's name. The
"next shift" rule is `nextShift` in `src/lib/worker.ts`; both are tested in `src/lib/worker.test.ts`. The worker is
not sent a message about a change yet: the label is seen when the page is opened.

## Check: the worker side on a phone (steps 2–8, 20 Nov 2026)

Everything a worker does is in four tabs at the bottom of the phone screen (375 px wide): **My week** (`/me`),
**Requests** (`/requests`: holiday, and leave early / come late), **Documents** (`/papers`) and **Inbox**
(`src/components/WorkerTabs.tsx`; the old address `/holiday` leads to Requests). Log in as **Eglė**; the demo clock is Wed 28 Oct.

| Do this | You should see |
|---|---|
| **My week** → the green card → **I’m sick** | "Which days are you sick?" with her coming days as big tick rows, the next shift already ticked. **Tell my manager** → "Your manager has been told. You don’t need to call anyone. Nobody else sees why." No reason is asked anywhere |
| A shift offer (play the Jonas story as Roberta) | **Accept** and **Decline** the same size, and under them "Saying no is fine and is never counted against you." |
| Sun 1 Nov in her week | "double pay · Why?" → "Sunday 1 November is a public holiday (All Saints’ Day)." and a small grey "Labour Code Art. 144" |
| Under the week | "October so far: 20 h." (with "of which … h double pay" when there are any), and what is still planned |
| **LT** at the top right | Every text of the three pages and the menu in Lithuanian; log out and in again: still Lithuanian |
| **My papers** | The four lines of the contract (Job, Started, Hours, Type); after a manager added the file: "New — please read it", **Open the contract**, **I’ve read it** (the time is kept) |
| **My papers** → a certificate | One sentence, e.g. "Your hygiene certificate expires in 20 days — upload the new one here"; **Add a new one** opens the phone camera and asks for the last day |
| **Ask for holiday** | "You have 20 days left in 2026" first; two dates; the line "This uses 2 of your days (only your working days count). After that you have 18 left."; **Send** |
| As **Roberta** → **Schedule** → box **Requests** | The holiday card: the dates, 2 working days, days left, per day who of the same station is free, the written request (PDF), **Approve** / **Say no** (a no needs a reason) |
| **Approve**, then as Eglė | Inbox: "Holiday approved · 29.10–31.10 · 18 days left"; the two days say "holiday" in her week |
| As **Roberta** → **Staff** → **Papers** next to a worker | First day of work, kind of contract, holiday days a year; add the contract file; dates and files of the certificates; whether the worker has read the contract |
| A wrong file there → **Remove** → **Yes, remove it** | "The contract file “…” of … was removed." The file is deleted for good (with the worker's "please read it" message for it); the one before counts again. Only the manager of that restaurant or the general manager can; a written holiday request cannot be removed. The change log keeps who removed what and when, not the file (function `remove_worker_file`, migration `20261120060000_remove_worker_file`) |

How it is built: migration `20261120050000_worker_side` (the 23rd): `profiles.lang`, the contract facts and
`leave_days` on `workers`, tables `worker_files`, `paper_reminders`, `holiday_requests`, and the functions
`add_worker_file`, `contract_read`, `send_paper_reminders`, `holiday_left`, `request_holiday`, `answer_holiday`,
`set_my_lang`. Files are sent by a plain form to `/papers/upload` (a photo is too big for a button) and opened at
`/papers/<id>`; the database decides who may read a file. **Every worker text is in `src/lib/worker-texts.ts`**,
English and Lithuanian side by side (Russian = one more block there and one word in the migration's check).
Logic with tests: `src/lib/worker.ts`, `src/lib/holiday.ts`, `src/lib/papers.ts`, tests in `src/lib/worker-side.test.ts`
(among them: a worker never sees another worker's papers, holiday or pay).

What it does NOT do, on purpose or yet:
- **No SMS.** Reminders about papers (60 and 30 days before the last day) and all answers come to the Inbox; on the
  real date a person with an own login also gets the e-mail "a message is waiting".
- Older kinds of Inbox messages (offers, sick, leave early) are still written in English only.
- A holiday can be asked only for days that are already in the schedule (her planned shifts are what is counted).
- VERIFY (law): 20 working days a year is the number for a five-day week (Labour Code Art. 126); the restaurants here
  work long and short weeks. The manager can set another number per worker. The Lithuanian wording of the written
  request and the Lithuanian texts were written by the assistant: a native speaker should read them once.
- Real contracts and certificates are personal data: on a public demo use invented files only.

## Check: worker requests — exactly five kinds (25 Nov 2026)

The worker's **Requests** tab asks "What would you like to ask?" with five choices; below them, one list of all her
requests with the answers. Every request ends with "Sent to {manager}. You'll get the answer here and in Inbox." (a swap:
"Sent to {colleague} first, then to {manager} …"). The manager answers all of them in the **Requests** box of the
schedule (Approve / Say no; a no needs a reason).

| Do this (as Eglė, demo clock Wed 28 Oct) | You should see |
|---|---|
| **Holiday** → Paid holiday, 30–31 Oct | Send stays grey until both days are picked, then "This uses 2 of your days · 18 left after" |
| **Holiday** → Unpaid day off, same days | "2 working days without pay · your 20 holiday days stay". Approved: the shifts disappear from the week; the holiday days do not change |
| **Swap a shift** → my Fri 30 Oct, Jonas P., his Thu 29 Oct | "You would work Thu 29 Oct instead of Fri 30 Oct; Jonas P. would work Fri 30 Oct." Only colleagues of her own station are offered, with day and time only |
| Log in as **Jonas** → Requests | "Eglė S. asks to swap a shift with you", Accept and Decline the same size. Accept → ShiftLex checks the work-time rules for both; a swap that breaks one stops here with the reason |
| **Days I can't work** → Sun 1 Nov, a reason, tick "I'd like extra shifts" | Roberta's schedule shows "asks: can't work" on that day and "wants extra shifts" next to the name. Approved: nobody offers her a shift on those days (replacement panel: "said they can't work this day — not offered") |
| **Certificate or my details** → phone / bank account / address / work certificate | Shows what is on file now; nothing changes until Roberta confirms. A bank account must be a correct IBAN (check digits). A certificate is made as a PDF (Lithuanian) and appears under **Documents** |
| As **Roberta** → Schedule → **Requests** | One list: holiday, leave early, swap, days, data, lending; each with Approve / Say no |

How it is built: migration `20261125000000_more_requests` (the 25th): `holiday_requests.paid`, tables `swap_requests`,
`unavailable_requests`, `data_requests`, `worker_private` (bank account and address, readable only by the worker and the
managers of her own restaurant, not by other restaurants' managers who can see a lent worker), and the functions
`request_swap` → `answer_swap_colleague` → `swap_checked` (system only, after the rule check in `src/lib/requests.ts`)
→ `answer_swap`; `request_unavailable` / `answer_unavailable` / `cant_work` / `wants_extra`; `request_data` /
`answer_data` / `iban_ok`. The change log records data requests without their values. Tests: `src/lib/requests.test.ts`.
VERIFY (law): the wording of a request for unpaid leave (Labour Code Art. 137) and of a work certificate.

## Check: the worker's Inbox and "Sent messages" (25 Nov 2026)

| Do this | You should see |
|---|---|
| As **Roberta** → **Sent messages** (menu) → demo button **Fill Eglė's Inbox with 5 example messages** (demo mode only) | It really does five things: Jonas sick on Thu 29 → Eglė is offered his shift; week 45 is sent to the workers; Eglė asks for 9–12 Nov and it is approved; her hygiene certificate runs out in 30 days (reminder); her Saturday is changed for a busy day (11:00–23:00). The table gets the matching text messages, status "test mode — not really sent" |
| Log in as **Eglė** → **Inbox** tab (red **5**) | One list, newest first, unread in bold, one button each: the offer **Accept / Decline** with "Answer by 10:00"; the week **Acknowledged**; the holiday **See my week**; the certificate **Upload new one**; the Saturday **Acknowledged**. After a button: "✓ You accepted at 08:00" (the time is kept) |
| **How we reach you** (link under the list) | Text messages on/off, e-mail on/off, language, and "At night (22:00–08:00) we wait until morning, unless it's urgent." With text messages off, her messages are in the Inbox only |
| An empty Inbox | "No messages. When your shifts change, you'll see it here and get an SMS." (an e-mail, or nothing, when she switched SMS off) |
| As **Roberta**, change a shift in a week already sent | The worker gets "Your shift on … was changed: …" with Roberta's reason, at once. The answer to a worker's own request is not repeated as a change |
| As **Lina** → **Sent messages** | All restaurants (a Restaurant column); Roberta sees only B, Povilas only C, a worker nothing |

How it is built: migration `20261125010000_worker_inbox` (the 26th): `notifications.kind / ref_id / acted / acted_at`,
`notice_kind()`, a `notify()` with the kind and the record, `act_on_notice()`, `profiles.notify_sms / notify_email` and
`set_my_reach()`, `notify_week_sent()` (called when a week is sent), the change message in the trigger
`mark_shift_change`, `sent_log()` for the managers' page, `demo_user_of()` for the demo button
(`src/lib/demo-inbox.ts`). A worker now gets every message also as a text message unless she switched them off
(still test mode). Found while checking this (fixed, with a test): accepting an offer on the website forgot the unpaid
breaks, counted 72 hours in a long week and refused (`offerProblems` in `src/lib/offer-answer.ts`). Tests:
`src/lib/inbox.test.ts`.

## Check: the worker's Documents page (25 Nov 2026)

| Do this | You should see |
|---|---|
| As **Eglė** → **Documents** | "Job: Cook · Grill station", "Started: …" (every demo worker has a start date), Hours, Type; the contract with **Open contract** |
| As **Roberta** → Staff → **Papers** next to Eglė → add a contract, then a second one | Eglė sees "Your contract was updated" and **I've read it**; pressed, "✓ You read it on …" (the time is kept) |
| Eglė → **What you need for work** | Contract, health check, hygiene certificate, first-aid certificate, safety briefing (and the residence permit for non-EU workers), each ✔ valid / ⚠ expires (or is due) in N days / ✘ missing, the ones needing action first. A missing photo item: "Missing. Take a photo of your certificate and enter the date it expires." Under a date: "We'll remind you on …" (60, else 30 days before) |
| Roberta → Staff → Papers → **Health check and safety briefing** | "Done on" and (optional) "Next by" for the health check (form E048: the doctor files it, the worker uploads nothing); the day of the safety briefing. Left empty, "next by" is one year later (VERIFY). The job can be changed in the contract form |
| Eglė → **My records** → **Print / save PDF** | Hours by month ("October 2026: 20 h", with double pay when there is any), extra shifts accepted, swaps, hours in other restaurants; a sheet for the print window |
| Bottom of the page | "Only you and your managers can open these files. Every view is logged." and **Who opened your files** |
| Another worker or another restaurant's manager tries `/papers/<id>` of Eglė's file | "Not found." Nothing is written down for them; every allowed opening is (`log_file_view`) |

How it is built: migration `20261125020000_documents` (the 27th): `workers.job`, start dates for the demo workers,
first-aid photos (`worker_files.kind = 'first_aid'`), table `worker_checks` with `set_worker_check()`, the date view
`v_paper_dates` with the checks, reminders that say "your manager will arrange it" for the checks, `log_file_view()`
and `views_of_my_files()`. The checklist is `src/lib/papers.ts`, My records `src/lib/records.ts`. Tests:
`src/lib/papers.test.ts` (among them: a worker cannot open another worker's documents).
VERIFY (law): the health-check interval for food workers and the safety-briefing interval (both taken as one year).

## Check: the Staff & stations page, read in 5 seconds (25 Nov 2026)

| Do this | You should see |
|---|---|
| As **Roberta** → **Staff** | Top: "18 active · 0 haven't logged in yet · 0 documents expiring this month · 90 missing". Each part is a link that filters the list (on a clean demo nobody has papers yet, so everyone shows ✘ 5 missing) |
| The list | Full width, grouped by station (Grill B-GR, Potato fryer B-FR …), one line per person: code · name · "Long week (even weeks)" / "Long week (odd weeks)" · login (● Active / ○ Not logged in yet / ◇ Demo) · documents (✔ / ⚠ / ✘) · "permit until …" only for non-EU workers. No e-mail, no buttons in the line |
| The note above the list | "This is week 44 (an even week). In each pair the person on the long week now comes first." |
| Type `B-01` or `marta` in the search box | The list shrinks while you type; "Showing: … · Show all" |
| Chips **Not logged in · Documents needed · Non-EU** | Only those people (the small number is how many). Non-EU in branch B: 3 people, each with a permit badge |
| Click a person | A panel on the right with **Details** (phone you can tap to call, citizenship, "Phone and citizenship" to change them, station and work pattern), **Login** and **Papers**; **Archive…** at the bottom |
| Login tab → an e-mail address → **Invite (create login)** | The one-time password box as before; the line now says "○ Not logged in yet" and the top "1 haven't logged in yet". Then the tab offers **New one-time password** (once they log in: **Reset password**), **Change e-mail**, **Switch off** |
| Papers tab | Contract, health check, hygiene, first aid, safety briefing (and residence permit), each ✔ / ⚠ / ✘; **Open the papers page →** for files and the contract facts |
| **Archive…** → **Cancel** | The same confirmation dialog as before; Cancel goes back to the panel |
| **+ Add worker** (top right) | The same panel with the form. After **Add worker** the panel opens on the new person's Login tab: "Added … Next: give a login." |
| **LT** / **EN** next to it | The whole page in Lithuanian or English, remembered with the login (the menu at the top stays English) |
| The window 1024 px wide | Each person still on one line; on a phone the lines wrap |

How it is built: `src/app/staff/page.tsx` (list, panel and dialogs from the address: `?f=`, `?q=`, `?worker=…&tab=`,
`?add=1`, `?archive=`), `src/lib/staff.ts` (summary, filters, grouping; everyone's checklist in four queries, the same
checklist as the papers page via `checklist()` in `src/lib/papers.ts`), `src/lib/staff-texts.ts` (EN + LT),
`StaffSearch.tsx`, `LoginBox.tsx` (the Login tab). Migration `20261125030000_demo_company_names` (the 28th) renames the
demo companies to **UAB Demo Kitchen A / B / C**. Tests: `src/lib/staff.test.ts` (among them: the demo data writes only
`@demo.shiftlex.lt` addresses). The Lithuanian should be read once by a native speaker.

## Check: the Schedule page shows the grid sooner (25 Nov 2026)

| Do this | You should see |
|---|---|
| As **Roberta** → **Schedule** | Under the title one row of chips: "Sent to workers …", "Every shift has someone", **✓ All rules OK** (or **⚠ n warnings**), **Requests: 0 waiting · 0 in progress**. No Warnings box and no Requests box above the grid |
| A week with a warning (e.g. branch A week 45 in your own data) → click **⚠ 1 warning** | The warning cards open under the chips; **Close** or the chip again hides them. A red name chip in the grid opens the same list at its card |
| **Requests: …** chip | A panel with **In progress** and **Already answered**. When something waits for your answer, the full Requests box shows by itself |
| **Demo · Wed 28 08:00 ▾** (top right) | A small menu with +30 min · +1 h · +6 h · +1 day and **Switch to real time** |
| Scroll down the grid | The row of days and the row **People planned** ("9/9", orange when fewer than needed, "closed" on a closed holiday) stay at the top |
| **Compact** / **Detailed** | Compact: one line per cell, a whole restaurant fits on a 1366×768 laptop screen. Remembered with your login (also after logging out) |
| **Today** · the week list | Today jumps to this week; the list reads "W44 · 26 Oct–1 Nov · now · sent" |
| Your own data, branch A week 44, as **Jovita** | Aurimas on Sat 31: "lent to Branch B · waiting for answer"; Requests: "0 waiting · 1 in progress", listed under **In progress** |
| The menu at the top | Schedule · Staff · Month end · Inbox · Rules (the general manager also All branches). **Staff** has the tabs Staff & stations / Work patterns, **Inbox** the tabs Inbox / Sent messages. **Password** is in the menu under your name |
| **⎙ Print week** | An A4 sheet lying on its side: company, branch, week, one line per person by station, hours. One page for 18 people |
| **LT** / **EN** | The Schedule page, its grid, the menu and the printed week in Lithuanian. Still English: the warning cards, the request cards, the replacement and move panels |

How it is built: `src/app/schedule/page.tsx` (`?show=warnings|gaps|requests`), `src/components/ScheduleGrid.tsx`
(`compact`, sticky days with a CSS subgrid, `coverage`, `lending`), `src/lib/schedule-view.ts` (coverage, in progress,
short week names, the menu), `src/lib/schedule-texts.ts` (EN + LT), `src/app/schedule/print/page.tsx`,
`src/components/SectionTabs.tsx`, `src/components/Header.tsx`. Migration `20261125040000_schedule_view` (the 29th):
`profiles.schedule_compact` and `set_my_schedule_view()`. Tests: `src/lib/schedule-view.test.ts`.
The day row stays on screen only when the whole week fits the window (from about 1000 px wide); narrower, the grid
scrolls sideways instead.

## Check: "Getting started" and "How do I…?" (25 Nov 2026)

| Do this | You should see |
|---|---|
| As **Roberta** (clean demo) → **Schedule** | At the top **Getting started · 3 of 6 done**: ✓ Check your stations · ✓ Add your staff · ✓ Invite them · **Make next week** (marked "next") · Send it to workers · Try "Someone is sick" in demo. Each one is a link to the page where it is done |
| Click **Try "Someone is sick" in demo** | A shift of tomorrow opens with **Mark sick (worker called in)**. Press it: the replacement list opens, and the list now says **4 of 6 done** |
| **Make next week** → Generate, then **Send it to workers** | Both tick themselves. When all six are done the card is gone |
| **Hide this list** | The card is gone for this login (also on another computer) |
| A restaurant that just signed up | Five steps (no demo try-out); "Make next week" first leads to Work patterns, as a week is made from patterns |
| The menu under your name → **How do I…?** | Seven manager cards (someone is sick tomorrow · a worker wants to leave early · busy day · a new person starts · someone leaves · end of the month · staff from another branch), then the four worker cards. Each card: three numbered steps and **Show me →** |
| Any **?** popup | A last line **How do I…? →** that opens the card for that situation (e.g. Staff → "A new person starts") |
| As **Eglė** → the menu under her name → **How do I…?** | Only the four worker cards (I'm sick · I want holiday · I want to swap a shift · my document runs out), each with **Show me** |
| **Print / save as PDF** on that page | A4 portrait, two pages: no menu, no buttons, two cards side by side, a line "ShiftLex — user guide · Printed …". This is the user guide appendix |
| **LT** / **EN** | The cards in Lithuanian. Button names of pages that are still English are quoted in English, as they appear on the screen |

How it is built: `src/lib/getting-started.ts` (when each step is done), `src/components/GettingStarted.tsx`,
migration `20261125050000_getting_started` (the 30th: `profiles.getting_started_hidden`, `set_my_getting_started()`);
`src/app/how/page.tsx` with `src/lib/how-texts.ts` (all cards EN + LT, the "Show me" pages, which card each "?" topic
opens). The old card "Welcome. Four steps…" (`FirstSteps`) is replaced by Getting started. Tests: `src/lib/how.test.ts`.

## Check: the Rules page, law texts corrected (25 Nov 2026)

| Do this | You should see |
|---|---|
| Open **The rules** (`/rules`) | At the top: "Based on the Labour Code of Lithuania. Checked against the official consolidated text on 28 October 2026. ShiftLex checks the schedule; the employer stays responsible." and "A 10:00–22:00 shift with a 2-hour unpaid break counts as 10 hours of work." |
| Any "Labour Code Art. …" (Rules page, warning cards, Month end, Patterns, a worker's papers) | A dotted link; it opens the official text of the Labour Code in a new tab |
| R4 · R8 · R10 · R12 | "Over the accounting period (here: one month) …" · R8 "no overlap" · the new R10 text with "The worker must agree to it" · R12 with "only for a reason, with 2 working days' notice" |
| R9 Overtime | Greyed out with "not checked yet": the site does not count overtime |
| Two shifts of one person back to back (10–18, then 18–22) | Now "Too little rest between two shifts" (R6), no longer R8; R8 is only for shifts at the same time |
| **LT** / **EN** at the top right | The whole page in Lithuanian ("DK 115 str. 3 d.") or English |

The date of the check is one constant, `LAW_CHECKED_ON` in `src/lib/rules/rules.ts`, next to `LAW_URL`. VERIFY (marked
in the code): the R9 numbers (8 / 12 / 180 h, Art. 119), that a worker must agree to work on a rest day (R10), the
2 working days (R12) and the article of R8; after checking them, change the date. Tests: `src/lib/rules/rules-page.test.ts`.

## Check: Reset demo, and Sent messages in LT / EN (25 Nov 2026)

| Do this | You should see |
|---|---|
| Demo mode, as **Roberta** → **Inbox** → tab **Sent messages** | Next to "Fill Eglė's Inbox with 5 example messages" a box **Reset demo** |
| In your own database | **Reset demo…** is greyed out: "Not in this database: it also holds your own work, and a reset would delete it. (a restaurant that signed up by itself, logins with real e-mail addresses)" |
| In a database with only the demonstration (a fresh install, or a work copy after `npm run db:reset`) → **Reset demo…** → **Yes, wipe it and rebuild the demo** | After about 10 seconds the login page; the demo is clean again: week 44, nobody sick, no messages, clock Wed 28 Oct 08:00 |
| **Fill Eglė's Inbox…** in a clean demo | Jonas sick → Thu 29 offer to Eglė · week 45 sent · holiday 9–12 Nov approved · hygiene certificate in 30 days · Saturday changed; the matching SMS lines in the table |
| LT (chosen on Schedule or Staff) | Sent messages, the demo buttons and the manager's Inbox in Lithuanian |

How it is built: `demo_reset_blockers()` (migration `20261125060000_demo_reset_check`, the 31st) names what is in the way
(never who); `src/lib/demo-reset.ts`; the button runs `scripts/db-setup.mjs --demo` (the same as `npm run db:reset:demo`),
so it only works where the website may rebuild its own database (PG_ADMIN_URL set: on this computer, never online).
Texts: `src/lib/sent-texts.ts`. Tests: `src/lib/demo-reset.test.ts`.

## Check: the manager's request cards in LT / EN (25 Nov 2026)

| Do this | You should see |
|---|---|
| As **Eglė** → **Requests**: a holiday, days I can't work (with "I'd like extra shifts"), a new phone number | Each ends with "Sent to Roberta. You'll get the answer here and in Inbox." (a swap: "Sent to … first, then to …") |
| As **Roberta**, LT chosen → **Schedule** → **Prašymai: 3 laukia** | The cards in Lithuanian: "Eglė S. prašo atostogų: spalio 30 d. – spalio 31 d. · 2 darbo dienos · šiais metais liko 20 d. (po šių – 18)", "negali dirbti …", "prašo pakeisti telefono numerį"; **Patvirtinti** / **Atsakyti ne** with a reason field |
| EN | The same cards with the English words as before |

Built in `src/lib/request-card-texts.ts` (used by `RequestCards.tsx`, `HolidayCard.tsx`, `LeaveCard.tsx`). The rule sentence
inside a swap that no longer fits still comes from the rules engine in English. Tests: `src/lib/request-cards.test.ts`.

## Check: home page, Lithuanian warning cards, papers page and print bars in LT (25 Nov 2026)

| Do this | You should see |
|---|---|
| Logged out → `http://localhost:3000/` | In Lithuanian: a small **Prisijungti** at the top, the headline, "Jokių baudų už neteisėtus grafikus. …", **Išbandyti demonstraciją** (green) and **Taisyklės** (white), two screenshots (schedule with a red rule card, Eglė's phone with her offer), four steps 01–04, three facts "11 · 1 · 0", the roles, the footer |
| **EN** | The same in English; the screenshots in English |
| **Išbandyti demonstraciją / Try the demo** | Logged in as Roberta (Manager B) without a password, on the Schedule in demo mode (the demo clock is switched on if the site was on the real clock) |
| The window 375 px wide | Nothing sticks out sideways; the two screenshots sit under each other |
| As a manager with LT → Schedule → **⚠ … įspėjimai** | The warning cards in Lithuanian, e.g. "Pamaina per ilga … Tr 28 pamaina trunka 13 darbo val. Riba – 12. Ką daryti: …" |
| Staff → a person → Papers → **Open the papers page** (LT) | "Dokumentai: …", "Sveikatos patikrinimas (forma E048)", every label in Lithuanian |
| Month end → the act or timesheet → **Print / save as PDF** (LT) | The bar above the sheet in Lithuanian ("Spausdinti / išsaugoti PDF"); the sheet itself was Lithuanian already |

Built in `src/app/page.tsx`, `src/app/actions.ts` (Try the demo), `src/lib/home-texts.ts` (`CONTACT_EMAIL` is empty: no
contact line until an address is given), `public/home-schedule[-lt].png`, `public/home-offer[-lt].png` (taken from a
clean demo with headless Edge), `src/lib/rules/messages.ts` (`hereLt`, `R12_CARDS_LT`), `src/lib/papers-manager-texts.ts`.
Tests: `src/lib/home-and-cards.test.ts`. VERIFY: "Data stored in the EU" for the online database (region) before deploys resume.

## If something goes wrong

- `npm` is "not recognized" → close and reopen VS Code (it reads the new PATH), or restart the computer.
- "connect ECONNREFUSED 127.0.0.1:5432" → PostgreSQL is not running: Windows Start → **Services** → `postgresql-x64-18` → Start.
- "password authentication failed" → the passwords in `.env.local` do not match; ask in the chat.
- "An unexpected Turbopack error … failed to create junction point … Access is denied" → Windows (OneDrive) refuses the folder links Turbopack makes in `.next/dev/node_modules` (for pg, rimraf …). Since 27 Nov 2026 `npm run dev` uses webpack (`next dev --webpack`), which makes no such links; Tailwind goes through PostCSS (`postcss.config.mjs`). If it ever shows again: stop the server, delete `.next`, start again.
- Anything else: copy the exact message into the chat.

## What was built (for the thesis, chapter 3)

**Database (`netlify/database/migrations/` — schema, then demo data; `scripts/db-setup.mjs`)**
- Tables: companies, branches, stations, workers, users, sessions, profiles (role + branch per login), shifts, schedule_weeks, audit_log; views `v_workers`, `v_shifts` add the worker code (B-002) and zone code (B-GR).
- **Row-level security** in PostgreSQL: a worker reads only their own rows, a manager only their branch, the general manager everything. The website connects as a limited role `shiftlex_app` and tells the database who the user is at the start of every request (`src/lib/db.ts`), so the database — not the page — decides what comes back.
- **Nobody deletes:** the website's role has no delete permission at all; workers are archived.
- **Logins:** passwords are stored only as bcrypt hashes (pgcrypto). The website cannot read the users table; it can only call `login()`, which returns a random session token kept in an http-only cookie.
- **Worker codes:** a trigger gives the next number in the branch (max + 1), so archived codes are never reused.
- **Audit log:** a trigger writes every insert/update of workers, stations, shifts and weeks, with who did it.

**Website (`src/`)**
- `lib/db.ts` the only door to the database · `lib/session.ts` who is logged in, `requireRole` · `lib/dates.ts` ISO weeks and Lithuanian public holidays (Art. 123(1)) · `lib/rotation.ts` work patterns as pure functions: which day of the cycle a date is, the week's shifts with unpaid breaks, 2× on holidays (or closed), the law check of a pattern and its coverage.
- Pages: `login`, `me` (worker), `schedule` (any week, **Generate from patterns**, add / change / remove / leave by hand, **Publish** with timestamp and the 7-day check, Art. 115(2)), `patterns` (draw, copy, check, archive patterns; branch break setting), `staff` (add/archive worker, add station, residence-permit badges: 4 months = renew, 1 month = urgent), `branches` (general manager).

**Rules engine (`src/lib/rules/rules.ts`) — step 3**
- Pure TypeScript: shifts in → list of broken rules out (rule, Labour Code article, error/warning, days, message). No database or screen inside, so every rule is tested on its own.
- R1 shift ≤ 12 h · R2 ≤ 52 planned h in any 7 days · R3 ≤ 60 h incl. overtime · R4 average ≤ 48 h over the accounting period · R5 ≤ 6 working days in 7 · R6 ≥ 11 h daily rest · R7 ≥ 35 h weekly rest · R8 no two shifts in a row · R10 holiday / rest-day work ≥ 2× · R11 night ≥ 1.5× · R12 published ≥ 7 days ahead, changes with a reason and 2 working days' notice.
- Rolling rules (R2, R3, R5, R7) check **every** 7-day window, not the calendar week; the schedule loads a week before and after, so windows crossing weeks are caught. One problem → one message (the worst window).
- The schedule shows problems live (red cells + chips + list). Clicking a shift opens **Move a shift**: each worker is checked before anything is saved; unlawful moves have no button, and `suggestSwap` finds a shift the receiver can give back so both pass. The server checks again before saving (never trusts the page), and every change is in the audit log with its reason.
- Open legal questions are marked `VERIFY` in the code: how R7's "any 7 days" is read, R11 for night hours only, R12's notice counting, the accounting period for R4.

**Step 4 — sick report, cover, escalation, lending, Inbox**
- Database (schema migration): tables `settings` (timers + demo clock, all changeable without code), `covers`, `offers`, `cover_events` (the readable timeline), `notifications` (Inbox + SMS log), `deadlines` (NP-SD2).
- Worker actions run **inside the database** and check who is asking: `report_sick()` (own shift only; marks it sick, opens the shift, creates the NP-SD2 deadline 5 working days later, logs, tells the branch manager only) and `answer_offer()` (own offer only; accept = written consent, the shift becomes *cover* or *lent* at ≥ 2×; decline is free).
- `src/lib/cover.ts`: ranks candidates (1 pair partner on a rest day, 2 trained for the station, 3 same station in another branch) and checks each with the rules engine; one offer at a time, 2 h to answer; after a decline or expiry the next candidate **in the branch** is asked automatically. Lending to another company is never automatic: the other branch's manager approves (a GM's own offer counts as approved).
- Escalation job `runEscalation()` (runs as "ShiftLex (automatic)"): 30 min → reminder SMS, 1 h → auto-offer to candidate 1, 6 h → general manager, evening before 18:00 → SMS to manager + GM; every step is logged and shown as "While you were away". Demo: clock buttons; real use: `/api/cron` called by a scheduler with `CRON_SECRET`.
- Notifications: Inbox always; a real **e-mail** "a message is waiting" to people with a login of their own, once e-mail is set up (see "Check: real e-mail"); SMS in **test mode** (written to the log, not sent). E-mail and SMS are held during 22:00–08:00 unless urgent (cover for today/tomorrow).
- Privacy between branches: a manager sees other branches' people only through `other_branch_candidates()` (name, code, station) and `candidate_shifts()` (shift times) — enough for the Labour Code check, nothing more. A lent worker becomes visible to the receiving branch's manager.
- Every worker can log in as `<code>@demo.shiftlex.lt` (e.g. b-001@…), password demo-demo.

**Step 5, part 1 — month end**
- Database (migration `20261112170000_month_end`): `month_closes` (who closed which month, with the timesheet as it was), `documents` (the generated files are stored in the database, protected by the same row-level security), `corrections` (a trigger writes down every shift change in a month that is already closed). The website's role may add documents and closes but never change or delete them.
- `src/lib/timesheet.ts` (pure, tested): one line per worker — hours at 1×, 2×, 1.5×, lent hours, sick days split employer (first 2 days of a sick period) / Sodra (from day 3), leave days, total, average per week with the R4 check (≤ 48 h, Art. 114(1), 119(3)). Hours only, never money.
- `src/lib/documents.ts`: the files. PDFs in Lithuanian with pdf-lib and the DejaVu Sans font (all Lithuanian letters): *darbo laiko apskaitos žiniaraštis*, *NP-SD2 pranešimų sąrašas*, *suteiktų darbo valandų aktas* (one per company that received hours). Excel with exceljs: hours by type with totals as formulas, NP-SD2, lent hours.
- `src/lib/month.ts`: loads the month for a branch and closes it — allowed from the last day of the month, once; stores the files; records that they went to the accountant (email is in test mode: recorded, not sent); tells the general manager.
- `src/app/month` (page + Close button), `src/app/documents/[id]` (download; the database decides who may read a file). The receiving branch's manager can read the hours act (`src/app/acts/[id]`), nothing else of the other branch.
- Open questions marked `VERIFY` in the code: how a "sick period" is counted, the official content of NP-SD2, the legal form of the lending act.

**Work patterns (15 Nov 2026) — any restaurant's schedule, not only the 4/3 rotation**
- Database (migration `20261115100000_patterns`): table `patterns` (name, 1–6 weeks, 7 × weeks days each `null` or `{start, end}`, an anchor Monday; `branch_id` null = shared example). Workers get `pattern_id` + `pattern_week` (start week). Stations get `headcount` (people needed a day). Branches get `break_rule` (unpaid breaks) and `closed_on_holidays`. Shifts get `break_minutes` and the kind `cancelled` (a removed shift stays in the history, hidden from the schedule).
- Row-level security: a manager reads the shared examples and their own branch's patterns and can only add or change their own branch's; the general manager all.
- Breaks are not working time (Art. 122(1)): hours, the rules engine and the timesheet count `end − start − break`. Night hours (22–06) are a part of the total, listed for the 1.5× pay (R11 is a warning).
- 7 shared examples (the demo restaurants all use "Long / short week"): 4/3 rotation (two halves), Long / short week, a 2-week kitchen cycle with Friday and Saturday times of their own, weekend part-time, 1 day on / 1 day off, Monday–Friday 08–17.
- Found with a real restaurant's schedule (Excel, not imported): 12 h shifts on a long week are 60 h without breaks (R2), 50 h with them; and a 7-day window that crosses two calendar weeks can reach 54.5 h although each calendar week is legal — why the check uses rolling windows.

**Real date or demo mode (16 Nov 2026)**
- One clock for everything: `settings.demo_now` in the database. Empty = the real time; set = the demo clock. The SQL helpers `app_now()` / `app_today()` read it, and the website asks `src/lib/clock.ts` (`getClock`) — no page uses the computer's own clock or a fixed date any more.
- `setClockMode` switches; migration `20261116100000_real_clock` adds `settings.demo_saved`, which remembers where the demo clock stood. Row-level security lets only a manager or the general manager change it.
- The schedule, the worker's page (now with ← / → weeks) and the general manager's overview open on the week of "today"; "past" (no changes) is measured against the same clock.
- `src/lib/ticker.ts` + `src/instrumentation.ts`: the escalation timer. When the server starts it begins checking once a minute; on the real date it runs the same `runEscalation()` as the demo clock buttons, in demo mode it does nothing. `runEscalation()` takes a database lock first, so two runs at the same time (timer and `/api/cron`) can never send a reminder twice.
- `src/lib/publish.ts`: a week can be published as soon as it has shifts, also when it was built only by hand (before, the Publish button needed "Generate" first).

**Plain language (16 Nov 2026)**
- No logic or database change: the rules engine still decides what is wrong and gives the numbers; `src/lib/rules/messages.ts` only decides how it is said (`explain()` turns one problem into title · law · this case · what to do · grey reference).
- `components/RuleCard.tsx` shows the cards (problems of one kind share a card, one line per person) and the one-line form used in lists of people; `components/Help.tsx` is the **?** icon (a plain `<details>`, no script); `components/Guide.tsx` the first-visit cards (the only place that uses the browser's localStorage).
- On the schedule a red chip next to a name jumps to its card, and a red shift opens with "Why this shift is red".

**Archiving with a last working day (16 Nov 2026)**
- Migration `20261116130000_archive_last_day`: `workers.last_day`; a manager may add a deadline for their own branch; the test phone numbers become `+3706000NNNN` (only the old placeholders are changed).
- `src/lib/archive.ts`: `archiveWorker` (shifts after the last day become `cancelled` with a note that remembers what they were, shifts up to it stay, a **2-SD** deadline for Sodra is added — VERIFY: due the next working day), `unarchiveWorker` (Undo: everything back, the deadline ticked off as not needed), `workersForWeek` (someone who is leaving still gets generated shifts up to the last day).
- Staff page: the confirmation dialog (`?archive=<id>`), the green bar with Undo for 10 seconds (`components/UndoBar.tsx`), "Show archived (n)" with the Sodra notice and "Mark as sent".
- "long week in even / odd weeks" (`longWeekParity` in `src/lib/rotation.ts`) is worked out from this week's calendar number. 2026 has 53 weeks, so in January the same people swap between even and odd, and the label follows.

**Busy days (16 Nov 2026)**
- Migration `20261116150000_busy_days`: table `busy_days` (one row per branch and day: `needs` = people needed per station that day, `note`, `cancelled` instead of deleting), readable and changeable only by the branch's manager and the general manager; `settings.busy_reminded` (the Monday the reminder was last sent).
- `src/lib/busy.ts`: `need()` (the busy day's number, otherwise the station's normal one — no per-weekday default), `saveBusyDays` (one set of numbers and one note for every day from the first to the last, at most 14 days in a row, not in the past), `lastBusyDay` (for "Copy from last busy day"), `removeBusyDays`, `mondayReminder` (once per Monday, an Inbox message to each branch manager).
- The reminder is sent by whatever runs the automatic job: the server's timer on the real date, `/api/cron` on serverless hosting, the clock buttons in demo mode.
- Busy days do not create shifts by themselves: they raise the number a station needs, so the schedule's "Too few people planned" box shows the gap and the manager adds the extra shifts, each checked against the law.

**Leave early / come late (16 Nov 2026)**
- Migration `20261116190000_leave_early`: table `leave_requests` (who, which shift, leave at / start at, what happens to the missing hours, the answer, who took over); `request_leave()` — the worker's request runs inside the database and checks the shift is theirs; `covers.pay_rate` and `offers.takeover_of`; `answer_offer()` now also pays a takeover what the manager's yes set and remembers who took over.
- `src/lib/leave.ts`: `splitOf` (the part kept and the part that remains, hours after unpaid breaks), `uncovered` (the hours of a station's day nobody covers — two rows 10–17 and 17–22 leave nothing, 10–17 alone leaves "17–22 nobody yet"), `takeoverRate`, `waitingCards` (each request with a suggestion for the remaining hours, own branch only, each person checked against the working-time limits), `approveLeave` / `refuseLeave` / `addMakeup`.
- After a yes there are two shift rows on that station and day with times that do not overlap: the shortened shift, and the remaining hours, which go to the suggested person as an ordinary offer (the same offer, timeline and "next person" steps as a sick cover).
- Pay of the remaining hours (in code comments only): a rest day at short notice after the week was sent = 2× (Art. 144(1)); planned at least 7 days ahead, or in a week not sent yet = 1× (Art. 115(2)) — VERIFY the second half. A 1× takeover is saved as a planned shift, never as a cover.
- Screens: the worker's Requests card and form (`components/LeaveForm.tsx`, live summary), the manager's card (`components/LeaveCard.tsx`) with the grey "Why …?" line (sentence in `rules/messages.ts`), the "Shared shift" row in the grid, the "Missing hours" column at Month end, three more columns in the payroll Excel.
- No screen shows a rule number or a legal word; the pronoun is "they" because the system does not know anyone's gender.
- Not done: the PDF timesheet has no column for the missing hours (the Excel has); "holiday days" are only shown as hours taken from holiday — the system keeps no holiday balance; a shift that ends after midnight cannot be split this way.

**Tests (`npm test`)**
- `lib/rules/messages.test.ts` (5): every rule has its three texts and no rule number in the title; the engine's numbers arrive in the sentence; the glossary rewrites the system's own messages; every help text is 2–3 sentences.
- `lib/leave.test.ts` (9): (a) 10–17 + 17–22 = nothing uncovered; (b) 10–17 alone = "17–22 nobody yet"; (c) a rest day after the week was sent = 2×, planned 7 days ahead = 1×; the split, the summary sentence and the three choices.
- `lib/busy.test.ts` (4): a busy day needs the manager's number and every other day the normal one; a quiet weekend needs 1 per station; ranges of days; how busy days are shown.
- `lib/rotation.test.ts` (15): long week in even or odd weeks (and the swap in January 2027); the 4/3 rotation as two patterns, long / short weeks (R2 without breaks, legal with them), the kitchen example (Fri 09–23 has a 2 h break; a window across two weeks breaks R2), closed on holidays, reserves.
- `lib/rules/rules.test.ts` (19): at least one test per rule, the rolling window, and the demo story (Paulius → Laima red, swap → green).
- `lib/timesheet.test.ts` (13): (d) the three choices for the missing hours give the right month-end lines; unpaid breaks, the story's October lines (Jonas, Eglė, Paulius), the sick-pay split, leave, night hours, R4, archived workers.
- `lib/documents.test.ts` (3): the PDFs are real PDFs; the Excel opens with the right sheets, numbers and formulas, and no money.
- `lib/story.test.ts` (18): leave early end to end (Eglė asks → Roberta's card → yes → Jonas's offer at double pay → accepted → two rows, nothing uncovered → month end right; "work them another day" with the reminder and the extra shift; a no with a comment; "nobody takes over" only when the station is still staffed); busy days in the database (Friday to Sunday with one set of numbers, copy from the last busy day, back to normal keeps the rows, another branch's manager is refused; the Monday reminder goes once to each branch manager with a link to next week); archiving with a last working day (later shifts removed, earlier kept, 2-SD deadline, Undo puts all back; another branch's manager and a worker cannot; phone numbers `+3706000NNNN`); the escalation timer (paused in demo mode; on the real date the reminder fires once after 30 min and the automatic offer after 1 h); the clock (a manager switches to the real date and back and the demo clock is remembered; a worker cannot; on the real date a past shift cannot be reported sick); a hand-built week can be published, an empty one cannot; branch A's long / short weeks cover every station once a day; a manager sees only her branch's patterns and cannot change another branch's; story 1 end to end incl. the escalation timeline; story 2 incl. decline, no candidates, approval, lent at 2×; a worker cannot report someone else sick; **October closes**: 4 documents, the Excel opens with the story's hours, a later change is a correction, Manager C reads only the lending act.
- `lib/security.test.ts` (11): right/wrong password, no access to password hashes, Eglė sees only herself, Roberta only branch B and cannot write to A, nobody can delete, B-019 is automatic, every change is in the audit log.
