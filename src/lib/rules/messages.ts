// How every rule is SAID to a restaurant manager, in plain words. One file, so the wording is easy to review.
// Each rule answers three questions:  what happened (title) · why it matters (law, in everyday words) · what to do (action).
// The rules engine (rules.ts) decides what is wrong and gives the numbers; nothing here changes what is allowed.
// The rule id and the article are kept for one small grey line under the text (and for the thesis).
import { dayLabel } from '../dates';
import { RULES, type RuleId, type Violation } from './rules';

export type RuleText = {
  title: string;    // what happened — no rule number, no article
  chip: string;     // the same in two or three words, for the small label next to a name
  law: string;      // why it matters: the law in one everyday sentence
  action: string;   // what to do now
};

// R12 covers three different situations, so it has three texts. Every other rule has one.
export type TextKey = Exclude<RuleId, 'R12'> | 'R12-late' | 'R12-reason' | 'R12-notice';

export const RULE_TEXT: Record<TextKey, RuleText> = {
  R1: {
    title: 'This shift is too long',
    chip: 'Shift too long',
    law: 'One shift may be at most 12 hours of work. Unpaid breaks do not count.',
    action: 'Make the shift shorter, or split it between two people.',
  },
  R2: {
    title: 'Too many hours in 7 days',
    chip: 'Too many hours',
    law: 'A worker may be planned for at most 52 hours in any 7 days in a row. Not only Monday to Sunday: any 7 days.',
    action: 'Click one of the red shifts. Then move it to someone else, make it shorter, or remove it.',
  },
  R3: {
    title: 'Too many hours in 7 days, even counting extra shifts',
    chip: 'Too many hours',
    law: 'With extra shifts and overtime together, nobody may work more than 60 hours in any 7 days in a row.',
    action: 'Give one of the red shifts to someone else. This person cannot take another extra shift now.',
  },
  R4: {
    title: 'Too many hours on average this month',
    chip: 'Month too full',
    law: 'Over the month a worker may work at most 48 hours a week on average.',
    action: 'Plan fewer hours for this person in the coming weeks, or share their shifts with a colleague.',
  },
  R5: {
    title: 'No day off in 7 days',
    chip: 'No day off',
    law: 'A worker may work at most 6 days in any 7 days in a row. Everyone needs a day off.',
    action: 'Free one of the red days: click the shift and move it to someone else.',
  },
  R6: {
    title: 'Too little rest between two shifts',
    chip: 'Too little rest',
    law: 'Between the end of one shift and the start of the next, a worker must have at least 11 hours of rest.',
    action: 'Start the second shift later, end the first one earlier, or give one of them to someone else.',
  },
  R7: {
    title: 'No long rest in 7 days',
    chip: 'No long rest',
    law: 'In any 7 days a worker must have one unbroken rest of at least 35 hours. That is about a day and a half off.',
    action: 'Free two days next to each other, or one day off followed by a late start.',
  },
  R8: {
    title: 'Two shifts at the same time, or one right after the other',
    chip: 'Two shifts at once',
    law: 'A worker cannot be on two shifts at once, or work two shifts in a row with no rest between them.',
    action: 'Give one of the two shifts to someone else.',
  },
  R10: {
    title: 'This shift must be double pay',
    chip: 'Must be double pay',
    law: 'Work on a public holiday, or an extra shift on a day off, is paid at least double.',
    action: 'Remove this shift and add it again. The site then marks it as double pay (2×) by itself.',
  },
  R11: {
    title: 'Part of this shift is night work',
    chip: 'Night work',
    law: 'Hours between 22:00 and 06:00 are night work. They are paid at least one and a half times the normal pay.',
    action: 'Nothing to change in the schedule. The night hours are listed on their own at Month end, so payroll can pay them.',
  },
  'R12-late': {
    title: 'This schedule was sent to workers too late',
    chip: 'Sent too late',
    law: 'Workers must see their schedule at least 7 days before it starts.',
    action: 'Nothing to undo — it is already sent. Next time send it by the Monday before. The late notice is recorded in the log.',
  },
  'R12-reason': {
    title: 'A reason is needed to change this week',
    chip: 'Reason needed',
    law: 'This week was already sent to workers. After that, the law allows a change only with a written reason.',
    action: 'Type the reason in the Reason box (for example “Laima asked for an extra shift”) and press the button again.',
  },
  'R12-notice': {
    title: 'This change comes at short notice',
    chip: 'Short notice',
    law: 'Workers must be told about a change at least 2 working days before the day. Later than that, the worker has to agree.',
    action: 'Ask the worker first. If they agree, save the change. The reason you type is kept as the record.',
  },
};

// Which text a problem gets (only R12 has more than one).
export function textKey(v: Violation): TextKey {
  if (v.rule !== 'R12') return v.rule;
  if (v.message.startsWith('announced')) return 'R12-late';
  return v.message.includes('reason') ? 'R12-reason' : 'R12-notice';
}

const hrs = (n: string) => `${n} hour${n === '1' ? '' : 's'}`;
const first = (re: RegExp, text: string) => text.match(re)?.[1];
// the engine's own sentence without the article, as a fallback
const asIs = (v: Violation) => { const t = v.message.replace(/ \(Art\.[^)]*\)$/, ''); return t.charAt(0).toUpperCase() + t.slice(1) + '.'; };

// "This case", in plain words, with the numbers the engine found. No subject, so it fits after a name
// ("Zukradeen: 56 hours planned …") and on its own ("56 hours planned …").
function here(v: Violation, week?: number): string {
  const m = v.message, d0 = v.days[0] ? dayLabel(v.days[0]) : '', d1 = v.days[1] ? dayLabel(v.days[1]) : '';
  let n: string | undefined;
  switch (textKey(v)) {
    case 'R1': return (n = first(/^([\d.]+) h shift/, m)) ? `The shift on ${d0} is ${hrs(n)} of work. The limit is 12.` : asIs(v);
    case 'R2': return (n = first(/^([\d.]+) h planned/, m)) ? `${hrs(n)} planned from ${d0} to ${d1}. The limit is 52.` : asIs(v);
    case 'R3': return (n = first(/^([\d.]+) h in 7 days/, m)) ? `${hrs(n)} from ${d0} to ${d1}, extra shifts included. The limit is 60.` : asIs(v);
    case 'R4': return (n = first(/average ([\d.]+) h/, m)) ? `${hrs(n)} a week on average. The limit is 48.` : asIs(v);
    case 'R5': return (n = first(/^(\d+) working days/, m)) ? `${n} working days from ${d0} to ${d1}. The limit is 6.` : asIs(v);
    case 'R6': return (n = first(/only ([\d.]+) h rest/, m)) ? `Only ${hrs(n)} of rest between the shifts on ${d0} and ${d1}. At least 11 are needed.` : asIs(v);
    case 'R7': return (n = first(/rest only ([\d.]+) h/, m)) ? `The longest rest from ${d0} to ${d1} is ${hrs(n)}. At least 35 are needed.` : asIs(v);
    case 'R8': return m.includes('overlap') ? `Already working at that time on ${d1}.` : `The shifts on ${d0} and ${d1} follow each other with no rest.`;
    case 'R10': return (n = first(/paid ([\d.]+)×/, m)) ? `The shift on ${d0} is marked ${n}× pay${m.startsWith('public holiday') ? ', and that day is a public holiday' : ', and it is an extra shift on a day off'}.` : asIs(v);
    case 'R11': return (n = first(/^([\d.]+) night hour/, m)) ? `${hrs(n)} of the shift on ${d0} ${n === '1' ? 'is' : 'are'} at night.` : asIs(v);
    case 'R12-late': {
      const what = week ? `Week ${week}` : 'This week';
      if ((n = first(/announced (\d+) days? ahead/, m)) === undefined) return asIs(v);
      return n === '0' ? `${what} was sent on the day it starts or later, so workers had 0 days’ notice.` : `${what} was sent only ${n} day${n === '1' ? '' : 's'} before it starts.`;
    }
    case 'R12-reason': return 'No reason was typed.';
    case 'R12-notice': return (n = first(/only (\d+) working day/, m)) ? (n === '0' ? `${d0} is less than one working day away.` : `${d0} is only ${n} working day${n === '1' ? '' : 's'} away.`) : asIs(v);
  }
}

// One problem, ready to show.
export type Explained = RuleText & { key: TextKey; level: Violation['level']; worker_id: string | null; here: string; ref: string };

export const ruleRef = (rule: RuleId) => `Rule ${rule} · Labour Code ${RULES[rule].article}`;

export function explain(v: Violation, week?: number): Explained {
  const key = textKey(v);
  return { ...RULE_TEXT[key], key, level: v.level, worker_id: v.worker_id, here: here(v, week), ref: ruleRef(v.rule) };
}

// One sentence for the message after a button was refused: "Too many hours in 7 days. 60 hours planned … The limit is 52."
export const oneLine = (v: Violation, week?: number) => { const e = explain(v, week); return `${e.title}. ${e.here}`; };

// The rules page: every rule with its plain text (R12 shows its first text).
export const textOf = (rule: RuleId): RuleText => RULE_TEXT[rule === 'R12' ? 'R12-late' : rule];

// "Why Lukas?" under a leave-early request: why this person is suggested for the remaining hours. Plain words only;
// the checks behind it are in cover.ts (who may be asked) and rules.ts (R1–R8 on every 7-day window, Art. 114, 115, 122).
export function whyTaker(c: { tier: 1 | 2 | 3; reserve: boolean }, station: string, start: string, end: string) {
  const when = start >= '16:00' ? 'free that evening' : end <= '13:00' ? 'free that morning' : 'free at that time';
  const fit = c.tier === 1 ? `Works at the ${station} too` : c.reserve ? `A reserve trained for the ${station}` : `Trained for the ${station}`;
  return `${fit}, ${when}, and within the law’s hours.`;
}

