// The short explanations behind every "?" icon, and the three cards a person sees on their first visit.
// One file, so the wording is easy to review. Each help text says what the panel is for and the one thing to do there.

export const HELP = {
  schedule: {
    title: 'Schedule',
    text: 'This is the week plan of your restaurant: one row per person, one box per day. Click an empty day to add a shift, or click a shift to change it. When the week is ready, press “Send to workers”.',
  },
  warnings: {
    title: 'Warnings',
    text: 'Here the site tells you when the plan breaks a rule of the Labour Code. Each card says what happened, why it matters and what to do. Fix the red ones before you send the week to workers.',
  },
  requests: {
    title: 'Requests',
    text: 'Workers can ask to leave early or come late. Approve it and ShiftLex finds someone for the remaining hours and tells both of them.',
  },
  deadlines: {
    title: 'Deadlines',
    text: 'When someone is sick, a notice must go to Sodra after the sick days end: by the 15th or the last day of the month (the next working day if that day is a weekend or a holiday). This list shows who was sick and the last day for each notice. Send the notices before the date shown.',
  },
  attention: {
    title: 'Needs attention',
    text: 'Everything in your restaurants that is waiting for someone: shifts with nobody yet, borrow requests, deadlines and residence permits that run out soon. Click a line to open it.',
  },
  monthEnd: {
    title: 'Month end',
    text: 'One line per worker with the hours of the month, by type. No money: payroll works out the pay. On the last day of the month press Close: the site makes the papers and sends them to the accountant.',
  },
  myWeek: {
    title: 'My week',
    text: 'These are your shifts for the week. Use the arrows to see other weeks. If you are ill, press “I am sick” on that day — you do not need anyone’s approval.',
  },
  replacement: {
    title: 'Find replacement',
    text: 'The site lists who can take this shift, best choice first, and checks the law for each person. Press Offer next to a name. A replacement is always asked, never ordered.',
  },
  staff: {
    title: 'Staff and stations',
    text: 'Everyone who works here, with their station and work pattern. To add someone new, fill in the form on the right. When someone leaves, press Archive and choose their last working day: later shifts are removed, their past hours stay, and their code is never used again. To let someone see their own week on their phone, press “Create login” in their row and type their e-mail address: you get a one-time password to pass on, and they choose their own password at the first login.',
  },
  patterns: {
    title: 'Work patterns',
    text: 'A pattern is a repeating plan, for example 4 days on and 3 days off. Draw one or copy an example, then give it to people on the Staff page. The site checks every pattern against the law before anyone follows it.',
  },
  inbox: {
    title: 'Inbox',
    text: 'News about your shifts arrives here: sick reports, offers, answers and reminders. Click a message to open what it is about.',
  },
  branches: {
    title: 'All branches',
    text: 'One card per restaurant with this week’s numbers. A red card has a shift with nobody yet. Click a card to open that restaurant’s schedule.',
  },
  busyDay: {
    title: 'Busy day',
    text: 'A big booking, a festival, a match night: on a busy day some stations need more people than usual. Choose the day, or several days in a row, and say how many people each station needs. The schedule then shows in red where too few people are planned.',
  },
  clock: {
    title: 'Real time or demo mode',
    text: 'Normally the site uses the real clock. Demo mode pretends it is Wed 28 Oct 2026, so the example story can be shown again and again. Switch back to real time when you are done.',
  },
  rules: {
    title: 'The rules',
    text: 'These are the Labour Code rules the site checks every time the schedule changes. You do not need to remember them: when one is broken, the schedule shows a card with what to do.',
  },
} as const;

export type HelpTopic = keyof typeof HELP;

// First visit: three short cards per role, shown once (the browser remembers that they were closed).
export type GuideRole = 'manager' | 'gm' | 'worker';
export const GUIDE: Record<GuideRole, { title: string; text: string }[]> = {
  manager: [
    { title: 'This is your schedule', text: 'One row per person, one box per day. Click an empty day to add a shift, or a shift to change it.' },
    { title: 'Red means a law problem; click it to see the fix', text: 'A red box breaks a rule of the Labour Code. Click it: the site says what is wrong and what to do.' },
    { title: 'When someone is sick, press Find replacement', text: 'The site lists who can take the shift, best choice first, and asks them for you.' },
  ],
  gm: [
    { title: 'These are your restaurants', text: 'One card each. Click a card to open its schedule: one row per person, one box per day.' },
    { title: 'Red means a law problem; click it to see the fix', text: 'A red box breaks a rule of the Labour Code. Click it: the site says what is wrong and what to do.' },
    { title: 'When someone is sick, press Find replacement', text: 'The site lists who can take the shift, best choice first, and asks them for you.' },
  ],
  worker: [
    { title: 'Your week', text: 'These are your shifts. Use the arrows at the bottom to see other weeks.' },
    { title: 'Offers: accept or decline, no reason needed', text: 'An extra shift is always a question, never an order. Saying no is never counted against you.' },
    { title: 'Need to leave early one day?', text: 'Requests → Leave early. We’ll sort out the rest of the shift.' },
  ],
};
