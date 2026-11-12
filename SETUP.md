# ShiftLex · setup (no coding)

Everything runs on this computer: **PostgreSQL 18** (open-source database) + the website (Next.js). Nothing is in the cloud yet.

Already done on this PC (1 Nov 2026): Node.js 26 and PostgreSQL 18 are installed, PostgreSQL runs as a Windows service (starts with the computer), `.env.local` holds the two database logins, and the demo database is loaded.

## How we work now (since 12 Nov 2026)

We work on this computer only (http://localhost:3000). Tested work is pushed to GitHub, but the public site
(shiftlex.netlify.app) is **not** updated: every commit message carries `[skip netlify]`, which tells Netlify to skip it.
The public site stays as it was on 12 Nov until we decide to deploy again; the first push without that mark deploys everything.

## Start the website

In VS Code: **File → Open Folder** → the `shiftlex` folder → **Terminal → New Terminal**, then:

```
npm run dev
```

Open **http://localhost:3000** → the Log in page. Click a demo account (password for all: `demo-demo`). Stop with **Ctrl + C**.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the website |
| `npm test` | Runs all automatic tests (55): rotation, rules engine, security, both step 4 stories, the timesheet and the month-end close. All should be green |
| `npm run db:update` | Applies new database changes and **keeps your data**. Use it after a change that touches the database |
| `npm run db:reset` | **Wipes** the database and loads the demo again (week 44, nobody sick yet, demo clock Wed 28 Oct 08:00), then any private files in `local/` |
| `npm run db:reset:demo` | The same, but without the private files in `local/`: the demo exactly as it is online |

## Private data (the `local/` folder)

Anything real that people have **not** agreed to publish goes in `local/*.sql`: the folder is **git-ignored**, so it stays on this computer only. `npm run db:reset` loads those files after the demo data. It is empty today.

Branch A (**Molas Grill LT**) shows the real first names of its staff: the restaurant and the people agreed (12 Nov 2026), and the names are part of the demo data (migration `20261112120000_branch_a_names`). Branches B and C, all surnames, phone numbers, company names and codes are fictional.

## On a new computer

1. Install **Node.js LTS** (https://nodejs.org) and **PostgreSQL** (https://www.postgresql.org/download/windows/ — remember the password you give the `postgres` user).
2. Copy `.env.example` → `.env.local`; put the `postgres` password in `PG_ADMIN_URL` and make up a password for `DATABASE_URL`.
3. `npm install` → `npm run db:reset` → `npm run dev`.

To look inside the database: open **pgAdmin 4** (installed with PostgreSQL) → Servers → PostgreSQL 18 → password = the admin password in `.env.local` (`PG_ADMIN_URL`, between `postgres:` and `@`) → Databases → shiftlex → Schemas → public → Tables.

## Check: step 1 (logins and roles)

| Click | You should see |
|---|---|
| Eglė S. (Worker) | "My week": her 3 shifts Fri–Sun, nothing about anyone else |
| Asta R. (Manager B) | Branch B schedule, 9 stations, 18 workers, "All shifts covered" |
| Jovita (Manager A) | Branch A (Molas Grill LT) schedule only (even typing `?branch=B` in the address shows A) |
| Lina (General manager) | All branches: 3 cards, all covered; tabs A/B/C on the schedule |
| As Asta, type `localhost:3000/branches` | Sent back to the schedule — managers cannot open the group page |
| As Eglė, type `localhost:3000/schedule` | Sent back to My week |

## Check: step 2 (staff, generate, publish)

| Click | You should see |
|---|---|
| Asta → **Schedule** | Week 44, green "Published 19 Oct" badge, no buttons (a published week is locked) |
| **Week 45 →** | "Not generated", empty grid |
| **Generate from rotation** | "Week 45 generated … 63 new shifts" (9 stations × 7 days). Jonas Mon–Wed, Eglė Thu–Sun (Thursday moved), Mon 2 Nov shows 2× (holiday) |
| **Publish week 45** | Green "Published …" badge; the message says it is less than 7 days ahead (Art. 115(2)) |
| **Staff** → Add a worker "Marta K.", station "No station (reserve)" | "Added Marta K. with code B-019"; on the schedule she is under "Not on a station yet" |
| Add another with station Grill, slot 1 | Refused: "That slot already belongs to Jonas P." |
| Svetlana P. in the list | Red badge "permit 2026-11-05 · … d left" (non-EU, under 1 month) |
| Archive Marta K., then add another worker | Marta under "Archived (1)"; the new one gets **B-020**, never B-019 again |

Afterwards run `npm run db:reset` to get the clean demo back.

## Check: step 3 (Labour Code rules engine)

| Click | You should see |
|---|---|
| Asta → **Schedule** (week 44) | Green line "✓ Every worker passes R1–R8 and R10–R12 this week" |
| Click **Paulius D.'s Friday 30** cell | Panel "Move a shift · Paulius D. · Fri 30". Every worker is listed with the result of the rules check, same station first |
| Look at **Laima V.** | Red **R2** "60 h planned in 7 days (Sat 24 – Fri 30), limit 52 h (Art. 115(3))" — and no Move button |
| Jonas P. | Red R2 too (he already has Mon–Thu). Had he reported sick (step 4), he would show "sick or on leave — not offered" |
| Type a reason, click **Swap: Paulius D. works Laima V.'s Wed 28** | "Swap saved … All rules pass" + amber R12 warning (Wednesday is today: 0 working days' notice, needs the worker's agreement). The grid stays green; Laima works Fri, Paulius Wed |
| Week 45 → Generate → Publish | Amber "Warnings this week · R12 … announced 1 days ahead, at least 7" |

`npm run db:reset` afterwards to start the demo again.

## Check: step 4 (sick report → cover offer → escalation → lending)

`npm run db:reset` first. The **demo clock** (top of the schedule) starts at Wed 28 Oct 08:00; its buttons move time forward and run the escalation timers.

**Story 1 — Jonas → Eglė (branch B)**

| Click | You should see |
|---|---|
| Log in as **Jonas P.** (story workers, bottom of the login page) → Thu 29 → **I am sick** → **Yes, I am sick** | "Reported sick…". Thursday shows *sick*. No approval needed |
| Log out → **Asta R.** → **Inbox (1)** | "Sick: Jonas P. (B-001) · Thu 29 Oct" + the same as SMS (test mode, below) |
| Click it | Schedule with **Find cover**: 1 Eglė S. (pair partner), 2 Lukas M. (trained for grill), 3 Rūta K. (branch A, needs Manager A's approval) — each "OK · all rules pass"; Tadas V. / Giedrius N. red R8 (already working). Sodra NP-SD2 due Thu 5 Nov |
| Do nothing: demo clock **+30 min** | "Automatic: reminder for B-GR Thu 29" (SMS to Asta) |
| **+30 min** again (09:00) | "Automatic: Offer sent to Eglė S. (B-002)". "While you were away" lists the automatic steps |
| Log out → **Eglė S.** (a phone-sized window works well) | Offer card "B-GR · Thu 29 · 10:00–22:00 · paid 2× · reply by 11:00", consent text, **Accept / Decline** |
| **Accept** | "The shift is yours, paid 2×". Thursday shows *B-GR · cover* |
| Log out → **Asta R.** → the grill on Thursday | Covered by Eglė at 2×; timeline: reported sick → reminder → auto-offer → accepted |

**Story 2 — branch C lends Paulius from B**

| Click | You should see |
|---|---|
| **Eimantas K.** → Thu 29 → I am sick → Yes | Reported |
| **Tomas G.** → Find cover on the fryer → **Offer to Rita S.** | Offer sent; the panel stays open |
| **Rita S.** → **Decline** | "Declined … never counted against you" |
| **Tomas G.** → Find cover | Rita "declined"; automatic: "No more candidates in branch C … choose someone from another branch". **Ask Manager B to lend** next to Paulius D. |
| Click it → log out → **Asta R.** | Blue box "Lending requests for your people" → **Approve** |
| **Paulius D.** → **Accept** | Thursday: "C-FR · lent · 2×" |
| **Tomas G.** → Schedule | Fryer row "Paulius D. (lent) B-004" on Thursday at 2× (the hours go on the B → C act in step 5) |

**Also try:** +6 h with an open shift → "GM told"; Lina (general manager) → Inbox shows the escalation and the **SMS log of everyone** (quiet hours: SMS after 22:00 wait until 08:00 unless it is cover for today/tomorrow).

## Check: step 5, part 1 (month end: "October closes and the Excel opens")

For the full picture do the two step 4 stories first (Jonas → Eglė, and branch C borrowing Paulius). Then:

| Click | You should see |
|---|---|
| **Asta R.** → **Month end** (top menu) | October 2026, one line per worker: hours 1×, hours 2×, lent hours, sick days (employer / Sodra), total, average per week. Jonas: 36 h + 1 sick day (employer). Eglė: 24 h + 12 h at 2×. Paulius: 24 h + 12 lent → C |
| Below the table | "Sick days · NP-SD2 for Sodra": Jonas, Thu 29, notice due Thu 5 Nov. "Lending between companies": Paulius, 12 h at 2× in C-FR |
| The Close box | "Can be closed from Sat 31, the last day of the month. Today is Wed 28." The Close button is grey |
| **Demo clock +1 day** three times | "Clock is now Sat 31 Oct 08:00." The Close button turns green |
| **Close October 2026** | "October 2026 · Branch B is closed. 4 documents were made and sent to accountant@demo.shiftlex.lt (test mode…)". Badge "Closed 31 Oct · Asta R." |
| **Download** next to "Payroll hours by type (Excel)" | An .xlsx file. It opens in Excel: sheet *Valandos* (hours by type, totals as formulas), *NP-SD2*, *Paskolintos valandos*, *Info*. No money anywhere |
| **Download** the timesheet, the NP-SD2 list, the lending act | Three PDFs in Lithuanian (žiniaraštis; NP-SD2 pranešimų sąrašas; suteiktų darbo valandų aktas B → C) with signature lines |
| **Schedule** → move or change an October shift (from 31 Oct on) → back to **Month end** | Amber box "Corrections after closing (1)" with what changed and who did it. The stored documents stay as they were |
| **Tomas G.** (Manager C) → **Month end** | His own (open) October, and under "Documents from other branches" the lending act B → C. He cannot open branch B's timesheet |
| **Lina** (General manager) → **Inbox** | "October 2026 · Branch B closed". On Month end she can open A, B and C |

Still to come in step 5: requests with PDF, the deadlines list, the document vault.

## If something goes wrong

- `npm` is "not recognized" → close and reopen VS Code (it reads the new PATH), or restart the computer.
- "connect ECONNREFUSED 127.0.0.1:5432" → PostgreSQL is not running: Windows Start → **Services** → `postgresql-x64-18` → Start.
- "password authentication failed" → the passwords in `.env.local` do not match; ask in the chat.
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
- `lib/db.ts` the only door to the database · `lib/session.ts` who is logged in, `requireRole` · `lib/dates.ts` ISO weeks and Lithuanian public holidays (Art. 123(1)) · `lib/rotation.ts` the 4/3 pair rotation as a pure function, 2× on holidays.
- Pages: `login`, `me` (worker), `schedule` (any week, **Generate from rotation**, **Publish** with timestamp and the 7-day check, Art. 115(2)), `staff` (add/archive worker, add station, residence-permit badges: 4 months = renew, 1 month = urgent), `branches` (general manager).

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
- Notifications: Inbox always; SMS in **test mode** (written to the log, not sent), held during 22:00–08:00 unless urgent (cover for today/tomorrow).
- Privacy between branches: a manager sees other branches' people only through `other_branch_candidates()` (name, code, station) and `candidate_shifts()` (shift times) — enough for the Labour Code check, nothing more. A lent worker becomes visible to the receiving branch's manager.
- Every worker can log in as `<code>@demo.shiftlex.lt` (e.g. b-001@…), password demo-demo.

**Step 5, part 1 — month end**
- Database (migration `20261112170000_month_end`): `month_closes` (who closed which month, with the timesheet as it was), `documents` (the generated files are stored in the database, protected by the same row-level security), `corrections` (a trigger writes down every shift change in a month that is already closed). The website's role may add documents and closes but never change or delete them.
- `src/lib/timesheet.ts` (pure, tested): one line per worker — hours at 1×, 2×, 1.5×, lent hours, sick days split employer (first 2 days of a sick period) / Sodra (from day 3), leave days, total, average per week with the R4 check (≤ 48 h, Art. 114(1), 119(3)). Hours only, never money.
- `src/lib/documents.ts`: the files. PDFs in Lithuanian with pdf-lib and the DejaVu Sans font (all Lithuanian letters): *darbo laiko apskaitos žiniaraštis*, *NP-SD2 pranešimų sąrašas*, *suteiktų darbo valandų aktas* (one per company that received hours). Excel with exceljs: hours by type with totals as formulas, NP-SD2, lent hours.
- `src/lib/month.ts`: loads the month for a branch and closes it — allowed from the last day of the month, once; stores the files; records that they went to the accountant (email is in test mode: recorded, not sent); tells the general manager.
- `src/app/month` (page + Close button), `src/app/documents/[id]` (download; the database decides who may read a file). The receiving branch's manager can read the lending act, nothing else of the other branch.
- Open questions marked `VERIFY` in the code: how a "sick period" is counted, the official content of NP-SD2, the legal form of the lending act.

**Tests (`npm test`)**
- `lib/rotation.test.ts` (8): Thursday moves, each station covered exactly once a day, 42 h average, holidays 2×.
- `lib/rules/rules.test.ts` (19): at least one test per rule, the rolling window, and the demo story (Paulius → Laima red, swap → green).
- `lib/timesheet.test.ts` (10): the story's October lines (Jonas, Eglė, Paulius), the sick-pay split, leave, night hours, R4, archived workers.
- `lib/documents.test.ts` (3): the PDFs are real PDFs; the Excel opens with the right sheets, numbers and formulas, and no money.
- `lib/story.test.ts` (4): story 1 end to end incl. the escalation timeline; story 2 incl. decline, no candidates, approval, lent at 2×; a worker cannot report someone else sick; **October closes**: 4 documents, the Excel opens with the story's hours, a later change is a correction, Manager C reads only the lending act.
- `lib/security.test.ts` (11): right/wrong password, no access to password hashes, Eglė sees only herself, Asta only branch B and cannot write to A, nobody can delete, B-019 is automatic, every change is in the audit log.
