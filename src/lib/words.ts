// The everyday words the website uses instead of technical or legal ones — one file, so every screen says the same.
// Lithuanian terms appear only inside the PDF documents. Technical words (database, role, security) are never shown.
//
//   technical / legal            what the screen says
//   published                    sent to workers
//   cover                        replacement
//   open shift                   nobody on this shift yet
//   accounting period            month
//   NP-SD2                       sick-leave notice to Sodra (NP-SD2)
//   2×                           double pay (2×)
//   rest day                     day off
export const W = {
  sent: 'sent to workers',
  Sent: 'Sent to workers',
  notSent: 'not sent to workers yet',
  send: 'Send to workers',
  replacement: 'replacement',
  Replacement: 'Replacement',
  findReplacement: 'Find replacement',
  replacementFound: 'Replacement found',
  nobodyYet: 'nobody on this shift yet',
  NobodyYet: 'Nobody on this shift yet',
  month: 'month',
  sodraNotice: 'sick-leave notice to Sodra (NP-SD2)',
  SodraNotice: 'Sick-leave notice to Sodra (NP-SD2)',
  doublePay: 'double pay (2×)',
  dayOff: 'day off',
  allRulesOk: 'follows all rules',
} as const;

// How a pay rate is said: 2 → "double pay (2×)", 1.5 → "one and a half pay (1.5×)".
export const pay = (rate: number | string) => {
  const r = Number(rate);
  return r >= 2 ? (r === 2 ? W.doublePay : `${r}× pay`) : r === 1.5 ? 'one and a half pay (1.5×)' : r > 1 ? `${r}× pay` : 'normal pay';
};

// What kind of shift it is, as a word (a planned shift needs no word).
export const kindWord = (kind: string) =>
  ({ cover: 'replacement', lent: 'lent', leave: 'leave', sick: 'sick', planned: '' } as Record<string, string>)[kind] ?? kind;

// Messages the system wrote earlier, or writes by itself (inbox, timelines, notes on shifts), are put into the same
// everyday words when they are shown. Applying it twice changes nothing.
const SWAPS: [RegExp, string][] = [
  [/Sodra NP-SD2/g, W.SodraNotice],
  [/(?<!\()NP-SD2/g, W.sodraNotice],
  [/Accepted on the phone\./g, 'Accepted in ShiftLex.'],
  [/“My papers”/g, '“Documents”'],                          // the worker's tab is called Documents (since 20 Nov 2026)   // people answer on the website (often on a phone), there is no app
  [/Paid 2×/g, 'Double pay (2×)'],
  [/paid 2×/g, W.doublePay],
  [/(?<![(\d.])2×/g, W.doublePay],
  [/Shift (\S+) opened\./g, 'Nobody is on shift $1 yet.'],
  [/Cover still open: /g, 'Still nobody on this shift: '],
  [/Still open after 6 h/g, 'Still nobody on the shift after 6 hours'],
  [/open for 6 h/g, 'has had nobody for 6 hours'],
  [/is still open/g, 'still has nobody'],
  [/Escalation: /g, 'Not solved yet: '],
  [/The shift is open\b/g, 'Nobody is on this shift yet'],
  [/\bopen shifts\b/g, 'shifts with nobody yet'],
  [/\bopen shift\b/g, 'shift with nobody yet'],
  [/This shift is already covered\./g, 'Someone has already taken this shift.'],
  [/Covered: /g, 'Replacement found: '],
  [/needs a cover\b/g, 'needs a replacement'],
  [/needs cover\b/g, 'needs a replacement'],
  [/found a cover\b/g, 'found a replacement'],
  [/find a cover\b/g, 'find a replacement'],
  [/Find cover\b/g, W.findReplacement],
  [/\bCover\b/g, W.Replacement],
  [/\bcover\b/g, W.replacement],
  [/No more candidates in branch (\w+) for /g, 'Nobody else in branch $1 can take '],
  [/candidate 1\b/g, 'the first person on the list'],
  [/\bnext candidate\b/g, 'next person'],
  [/Evening-before alert\./g, 'The shift is tomorrow.'],
  [/written consent/g, 'agreed in writing'],
  [/\bnot published\b/g, W.notSent],
  [/\bPublished\b/g, W.Sent],
  [/\bpublished\b/g, W.sent],
  [/accounting period/g, W.month],
  [/\brest day\b/g, W.dayOff],
];

export function plain(text: string | null | undefined): string {
  let out = text ?? '';
  for (const [from, to] of SWAPS) out = out.replace(from, to);
  return out;
}
