// The texts of the manager's Schedule page, its grid, the printed week, and the menu at the top, in English and
// Lithuanian side by side. The manager picks LT / EN on the Schedule or Staff page (saved with the login).
// Still English on purpose: the rule cards (src/lib/rules/messages.ts), the request cards, the replacement and move
// panels, and messages stored in the database.
// NOTE: the Lithuanian was written by the developer's assistant and should be read once by a native speaker.
import type { Lang } from './worker-texts';
import { ltCount } from './staff-texts';

const s = (n: number) => (n === 1 ? '' : 's');
const n1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const en = {
  // the "Getting started" checklist on Schedule, and the guide
  howDoI: 'How do I…?',
  gsTitle: 'Getting started', gsCount: (n: number, total: number) => `${n} of ${total} done`, gsHide: 'Hide this list',
  gsHideHint: 'Every step is also under “How do I…?” in the menu under your name.',
  gsItems: { stations: 'Check your stations', staff: 'Add your staff', invite: 'Invite them', week: 'Make next week', send: 'Send it to workers', sick: 'Try “Someone is sick” in demo' } as Record<string, string>,
  gsStations: (n: number) => (n ? `${n} station${s(n)}: names and people needed a day` : 'none yet: e.g. Grill, Bar'),
  gsStaff: (n: number) => (n ? `${n} ${n === 1 ? 'person' : 'people'} with a station and a pattern` : 'nobody yet'),
  gsInvite: (workers: number, without: number) => (!workers ? 'add your staff first' : without ? `${without} still without a login` : 'everyone can log in'),
  gsWeek: (week: number, needPattern: boolean) => (needPattern ? 'first draw a work pattern' : `week ${week}: “Generate from patterns”`),
  gsSend: (week: number) => `week ${week}: workers see it on their phone`,
  gsSick: 'click a shift of tomorrow → “Mark sick”',
  gsNext: 'next',
  // the menu at the top (managers and the general manager)
  navAll: 'All branches', navSchedule: 'Schedule', navStaff: 'Staff', navMonth: 'Month end', navInbox: 'Inbox', navRules: 'Rules',
  account: 'Your account', password: 'Password', logOut: 'Log out',
  role: (role: string, letter: string | null) => (role === 'gm' ? 'General manager' : role === 'manager' ? `Manager ${letter ?? ''}`.trim() : 'Worker'),
  // tabs inside a menu item
  tabStaff: 'Staff & stations', tabPatterns: 'Work patterns', tabInbox: 'Inbox', tabSent: 'Sent messages',
  langLabel: 'Language of this page',

  // the top of the Schedule page
  title: 'Schedule',
  weekLine: (week: number, range: string, place: string) => `Week ${week} · ${range} · ${place}`,
  sent: (when: string) => `Sent to workers ${when}`,
  draft: 'Draft · not sent to workers yet', emptyWeek: 'Empty week',
  openShifts: (n: number) => `${n} shift${s(n)} with nobody yet`, allFilled: 'Every shift has someone',
  gaps: (n: number) => `${n} gap${s(n)}: too few people planned`,
  sick: (n: number) => `${n} sick`,
  rulesOk: '✓ All rules OK',
  warnings: (n: number) => `⚠ ${n} warning${s(n)}`,
  toFix: (n: number) => `${n} to fix`,
  requestsChip: (n: number, m: number) => `Requests: ${n} waiting · ${m} in progress`,
  // the demo pill
  demoPill: (time: string) => `Demo · ${time}`,
  todayPill: (date: string) => `Today · ${date}`,
  clockMenu: 'Clock',
  demoExplain: (day: string) => `This copy of ShiftLex pretends today is ${day}. Move the pretend clock to see what happens next.`,
  realExplain: 'The site uses the real clock. To see the demo story (week 44, Wed 28 Oct), switch to demo mode.',
  remindersAuto: 'Reminders after a sick report are sent by themselves.',
  moveClock: 'Move the pretend clock',
  clockSteps: ['+30 min', '+1 h', '+6 h', '+1 day'],
  switchReal: 'Switch to real time', switchDemo: 'Switch to demo mode',
  // requests
  requestsTitle: 'Requests', noneWaiting: 'No requests waiting.', close: 'Close',
  inProgressHead: 'In progress', answeredHead: 'Already answered', nothingInProgress: 'Nothing in progress.', nothingAnswered: 'Nothing answered lately.',
  borrowAsk: 'Another restaurant asks to borrow one of your people. Nothing happens until you answer.',
  borrowLine: (zone: string, day: string, pay: string) => `→ ${zone} · ${day} · ${pay} · the hours go on the month-end paper between the two companies`,
  approve: 'Approve', refuse: 'Refuse',
  lending: (status: string, approved: boolean, first: string) =>
    status === 'refused' ? `refused: nothing changes for ${first}`
      : !approved ? 'no longer needed'
        : status === 'pending' ? `approved · waiting for ${first}’s answer`
          : status === 'accepted' ? `approved · ${first} accepted and works there that day`
            : status === 'declined' ? `approved · ${first} said no`
              : `approved · ${first} did not answer in time`,
  leaveClash: (names: string) => `${names} are on leave at the same time. Nobody of this station is planned unless you add someone.`,
  and: ' and ',
  // hours to make up
  owesTitle: 'Hours to make up', owesDone: (name: string, h: number) => `✓ ${name}’s ${h} hours are already planned as an extra shift.`,
  owesHint: (name: string) => `Choose a day this month that is still ahead. ShiftLex adds a shift of that length for ${name} and checks it against the law first.`,
  day: 'Day', start: 'Start', end: 'End', addExtra: 'Add the extra shift', cancel: 'Cancel',
  awayTitle: 'While you were away — done automatically',
  branchTab: (l: string) => `Branch ${l}`,
  // moving between weeks
  prevWeek: (n: number) => `← Week ${n}`, nextWeek: (n: number) => `Week ${n} →`, today: 'Today', goToWeek: 'Go to a week',
  weekOption: (week: number, range: string, state: 'sent' | 'draft' | 'none', now: boolean) =>
    `W${week} · ${range}${now ? ' · now' : ''} · ${state === 'sent' ? 'sent' : state === 'draft' ? 'not sent' : 'empty'}`,
  busyButton: '+ Busy day',
  generate: 'Generate from patterns', send: (n: number) => `Send week ${n} to workers`,
  viewLabel: 'How the grid looks', compact: 'Compact', detailed: 'Detailed',
  printWeek: 'Print week',
  // busy days
  busyTitle: 'Busy days this week', busyNeeds: (x: string) => `needs ${x}`, normalNumber: 'the normal number of people', change: 'Change',
  busyDay: 'Busy day', alreadyBusy: 'already marked as busy',
  busyExplain: 'Expecting more guests? Say how many people each station needs. The schedule then shows where too few are planned, so you can add shifts before you send the week to workers. A day you do not mark keeps the normal number.',
  firstBusy: 'First busy day', lastBusy: 'Last busy day',
  busyRangeHint: 'Days in a row get the same numbers, for example Friday to Sunday. For one day, give the same date twice.',
  normally: (n: number) => `normally ${n}`, peopleNeeded: (st: string) => `${st}: people needed`,
  note: 'Note: why is it busy?', notePh: 'e.g. company party, 60 guests',
  copiedFrom: (day: string) => `Filled in from the last busy day, ${day}. Change anything you like, then save.`,
  saveBusy: 'Save busy days', copyLast: (day: string) => `Copy from last busy day (${day})`, noEarlier: 'No earlier busy day to copy from yet.', backNormal: 'Back to normal days',
  // too few people
  gapsTitle: (n: number) => `Too few people planned at ${n === 1 ? 'one station' : `${n} stations`} on some days`,
  gapsHint: 'Give someone that station and a pattern whose days fit (Staff page) and generate again — or click a day off to add a shift by hand.',
  gapLine: (day: string, have: number, need: number, busy: boolean) => `${day} ${have} of ${need}${busy ? ' (busy day)' : ''}`,
  // warnings
  warningsTitle: 'Warnings', lawProblems: (n: number) => `${n} law problem${s(n)} to fix this week`, infoOnly: 'Nothing to fix — for your information',
  noWarnings: '✓ No warnings this week — the schedule follows all rules.', monthAvg: 'The average over the month is checked at Month end.',
  // an empty week
  emptyWeekText: (n: number) => `Week ${n} has no shifts yet.`,
  emptyHint: 'Fill it from each person’s work pattern, check it, change single days by hand, then send it to workers.',
  generateN: (n: number) => `Generate week ${n}`,
  // add a shift by hand
  addTitle: 'Add a shift by hand', addHint: 'Checked against the Labour Code before it is saved. The unpaid break is set from the branch setting (Patterns page).',
  station: 'Station', reasonSent: 'Reason (this week was already sent to workers)', reasonPh: 'e.g. extra cook for a big booking', addShift: 'Add shift',
  footer: 'Generate fills the week from each person’s work pattern (drawn on the Patterns page). Single days can be added, changed or removed by hand. “Send to workers” records the moment workers were told. Every shift is checked against the law over any 7 days in a row, also across two weeks.',

  // the grid
  everyShift: 'Every shift', usualShift: 'Usual shift',
  unpaidBreak: (h: number) => `${n1(h)} h unpaid break`, noBreak: 'no unpaid break', paidHours: (h: number) => `${n1(h)} paid hours`,
  otherHours: 'a shift with other hours shows them in its cell',
  todayMark: ' · today', busyMark: 'busy day', closedMark: 'Closed · ', holidayMark: 'Holiday · ',
  holidayClosedTip: 'A public holiday (Labour Code Art. 123). This restaurant is closed on public holidays: see the Patterns page.',
  holidayPayTip: 'A public holiday (Labour Code Art. 123). Work on this day is paid double (Art. 144).',
  busyTip: (note: string) => `Busy day${note ? `: ${note}` : ''} — click to change`, markBusyTip: 'Mark this day as busy (more people needed)',
  coverageLabel: 'People planned',
  coverageTip: (filled: number, needed: number) => `${filled} of the ${needed} people the stations need that day${filled < needed ? ': too few' : ''}`,
  closedCell: 'closed',
  needsADay: (n: number) => `needs ${n} a day`,
  nobodyYetRow: 'Nobody yet', needsReplacement: 'needs a replacement', findReplacement: 'Find replacement',
  whosOn: (station: string) => `Who’s on ${station.toLowerCase()}`, sharedTip: 'A day that two people share: who is there first, and who takes over',
  oneLess: 'one person less', nobodyYet: 'nobody yet', oneLessTip: (span: string) => `${span}: one person less (approved)`, nobodyYetTip: (span: string) => `${span}: nobody yet`,
  wantsExtra: 'wants extra shifts', wantsExtraTip: 'Asked for extra shifts (Requests)', byHand: 'by hand', patternTip: (p: string) => `Work pattern: ${p}`,
  weekName: (name: string) => name,
  archived: 'Archived', fromBranch: (name: string) => `from ${name}`,
  dayOff: 'day off', sickWord: 'sick', leaveWord: 'leave',
  leavesEarly: (t: string) => `leaves early ${t}`, comesLate: (t: string) => `comes late ${t}`, takesOver: (t: string) => `takes over ${t}`, coversUntil: (t: string) => `covers until ${t}`,
  cantWork: 'can’t work', asksCantWork: 'asks: can’t work',
  lentWaiting: (branch: string) => `lent to ${branch} · waiting for answer`, lentTo: (branch: string) => `lent to ${branch}`,
  addShiftTip: 'Add a shift on this day', takeLeaveTip: 'Take the leave away', changeTip: 'Change, move or remove this shift', clickToChange: 'Click to change, move or remove this shift',
  paidTip: (span: string, breakH: number, paid: number) => `${span}${breakH ? `, ${n1(breakH)} h unpaid break` : ''}: ${n1(paid)} paid hours`,
  ruleChipTip: (here: string) => `${here} Click to see what to do.`,
  noStations: 'No stations yet. Add stations and workers on the Staff page, then come back to plan the week.',
  reserveTitle: 'Not on a station yet', reserveSub: '· reserve, no shifts from a pattern',
  legend: ['Shifts come from each person’s work pattern (Patterns page)', 'Blue = public holiday, double pay (2×)', 'Orange = sick', 'Amber day = busy day, more people needed', 'Dashed green = nobody on this shift yet', 'Red = a law problem — click it to see the fix'],
  legendClick: 'Click a shift to change it, a day off to add one',
  pay: (rate: number) => (rate >= 2 ? (rate === 2 ? 'double pay (2×)' : `${rate}× pay`) : rate === 1.5 ? 'one and a half pay (1.5×)' : rate > 1 ? `${rate}× pay` : 'normal pay'),
  kind: (kind: string) => (({ cover: 'replacement', lent: 'lent', leave: 'leave', sick: 'sick', planned: '' } as Record<string, string>)[kind] ?? kind),

  // the printed week
  printTitle: 'WEEK SCHEDULE', printSub: (company: string, branch: string, week: number, range: string) => `${company} · ${branch} · week ${week} · ${range}`,
  printBack: 'Back to Schedule', printState: (sent: string | null) => (sent ? `Sent to workers ${sent}.` : 'Draft: not sent to workers yet, it may still change.'),
  printKey: 'Times are the shift start and end; 2× = double pay (public holiday); “sick”, “leave” as written. Made with ShiftLex.',
  printName: 'Worker', printHours: 'Hours', printed: (at: string) => `Printed ${at}`,
};
export type ScheduleTexts = typeof en;

const lt: ScheduleTexts = {
  howDoI: 'Kaip man…?',
  gsTitle: 'Pradžia', gsCount: (n, total) => `atlikta ${n} iš ${total}`, gsHide: 'Slėpti šį sąrašą',
  gsHideHint: 'Visi žingsniai yra ir skiltyje „Kaip man…?“ – meniu po Jūsų vardu.',
  gsItems: { stations: 'Patikrinkite darbo vietas', staff: 'Pridėkite darbuotojus', invite: 'Pakvieskite juos', week: 'Sudarykite kitą savaitę', send: 'Išsiųskite ją darbuotojams', sick: 'Išbandykite „Kažkas serga“ demonstracijoje' },
  gsStations: (n) => (n ? `${n} ${ltCount(n, 'darbo vieta', 'darbo vietos', 'darbo vietų')}: pavadinimai ir žmonių skaičius per dieną` : 'dar nėra: pvz., Grilis, Baras'),
  gsStaff: (n) => (n ? `${n} ${ltCount(n, 'žmogus', 'žmonės', 'žmonių')} su darbo vieta ir šablonu` : 'dar nėra'),
  gsInvite: (workers, without) => (!workers ? 'pirmiausia pridėkite darbuotojus' : without ? `${without} dar be prisijungimo` : 'visi gali prisijungti'),
  gsWeek: (week, needPattern) => (needPattern ? 'pirmiausia nubraižykite šabloną' : `${week} savaitė: „Sudaryti pagal šablonus“`),
  gsSend: (week) => `${week} savaitė: darbuotojai ją mato telefone`,
  gsSick: 'spustelėkite rytojaus pamainą → „Mark sick“',
  gsNext: 'toliau',
  navAll: 'Visi padaliniai', navSchedule: 'Grafikas', navStaff: 'Darbuotojai', navMonth: 'Mėnesio pabaiga', navInbox: 'Pranešimai', navRules: 'Taisyklės',
  account: 'Jūsų paskyra', password: 'Slaptažodis', logOut: 'Atsijungti',
  role: (role, letter) => (role === 'gm' ? 'Generalinis vadovas' : role === 'manager' ? `Vadovas ${letter ?? ''}`.trim() : 'Darbuotojas'),
  tabStaff: 'Darbuotojai ir darbo vietos', tabPatterns: 'Darbo grafiko šablonai', tabInbox: 'Pranešimai', tabSent: 'Išsiųsti pranešimai',
  langLabel: 'Šio puslapio kalba',

  title: 'Darbo grafikas',
  weekLine: (week, range, place) => `${week} savaitė · ${range} · ${place}`,
  sent: (when) => `Išsiųsta darbuotojams ${when}`,
  draft: 'Juodraštis · darbuotojams dar neišsiųsta', emptyWeek: 'Tuščia savaitė',
  openShifts: (n) => `${n} ${ltCount(n, 'pamaina', 'pamainos', 'pamainų')} be žmogaus`, allFilled: 'Visos pamainos turi žmogų',
  gaps: (n) => `${n} ${ltCount(n, 'spraga', 'spragos', 'spragų')}: suplanuota per mažai žmonių`,
  sick: (n) => `${n} ${ltCount(n, 'serga', 'serga', 'serga')}`,
  rulesOk: '✓ Visos taisyklės laikomasi',
  warnings: (n) => `⚠ ${n} ${ltCount(n, 'įspėjimas', 'įspėjimai', 'įspėjimų')}`,
  toFix: (n) => `${n} reikia ištaisyti`,
  requestsChip: (n, m) => `Prašymai: ${n} laukia · ${m} vykdoma`,
  demoPill: (time) => `Demo · ${time}`,
  todayPill: (date) => `Šiandien · ${date}`,
  clockMenu: 'Laikrodis',
  demoExplain: (day) => `Ši ShiftLex kopija apsimeta, kad šiandien ${day}. Pasukite laikrodį, kad pamatytumėte, kas vyks toliau.`,
  realExplain: 'Svetainė naudoja tikrą laiką. Norėdami pamatyti demonstracinę istoriją (44 savaitė, spalio 28 d.), įjunkite demonstracinį režimą.',
  remindersAuto: 'Priminimai po pranešimo apie ligą siunčiami automatiškai.',
  moveClock: 'Pasukti demonstracinį laikrodį',
  clockSteps: ['+30 min.', '+1 val.', '+6 val.', '+1 d.'],
  switchReal: 'Įjungti tikrą laiką', switchDemo: 'Įjungti demonstracinį režimą',
  requestsTitle: 'Prašymai', noneWaiting: 'Laukiančių prašymų nėra.', close: 'Uždaryti',
  inProgressHead: 'Vykdoma', answeredHead: 'Jau atsakyta', nothingInProgress: 'Nieko nevykdoma.', nothingAnswered: 'Pastaruoju metu atsakymų nebuvo.',
  borrowAsk: 'Kitas restoranas prašo paskolinti vieną Jūsų darbuotoją. Niekas nesikeis, kol neatsakysite.',
  borrowLine: (zone, day, pay) => `→ ${zone} · ${day} · ${pay} · valandos bus įrašytos į mėnesio pabaigos aktą tarp dviejų įmonių`,
  approve: 'Patvirtinti', refuse: 'Atsisakyti',
  lending: (status, approved, first) =>
    status === 'refused' ? `atsisakyta: ${first} niekas nesikeičia`
      : !approved ? 'nebereikia'
        : status === 'pending' ? `patvirtinta · laukiama, ką atsakys ${first}`
          : status === 'accepted' ? `patvirtinta · ${first} sutiko ir tą dieną dirba ten`
            : status === 'declined' ? `patvirtinta · ${first} atsisakė`
              : `patvirtinta · ${first} laiku neatsakė`,
  leaveClash: (names) => `${names} atostogauja tuo pačiu metu. Iš šios darbo vietos niekas nesuplanuotas, nebent ką nors pridėsite.`,
  and: ' ir ',
  owesTitle: 'Atidirbtinos valandos', owesDone: (name, h) => `✓ ${name}: ${h} val. jau suplanuotos kaip papildoma pamaina.`,
  owesHint: (name) => `Pasirinkite dar būsimą šio mėnesio dieną. ShiftLex pridės tokios trukmės pamainą (${name}) ir pirmiausia patikrins ją pagal įstatymą.`,
  day: 'Diena', start: 'Pradžia', end: 'Pabaiga', addExtra: 'Pridėti papildomą pamainą', cancel: 'Atšaukti',
  awayTitle: 'Kol Jūsų nebuvo – atlikta automatiškai',
  branchTab: (l) => `Padalinys ${l}`,
  prevWeek: (n) => `← ${n} sav.`, nextWeek: (n) => `${n} sav. →`, today: 'Šiandien', goToWeek: 'Pereiti į savaitę',
  weekOption: (week, range, state, now) => `${week} sav. · ${range}${now ? ' · dabar' : ''} · ${state === 'sent' ? 'išsiųsta' : state === 'draft' ? 'neišsiųsta' : 'tuščia'}`,
  busyButton: '+ Įtempta diena',
  generate: 'Sudaryti pagal šablonus', send: (n) => `Siųsti ${n} savaitę darbuotojams`,
  viewLabel: 'Kaip rodyti grafiką', compact: 'Glaustai', detailed: 'Išsamiai',
  printWeek: 'Spausdinti savaitę',
  busyTitle: 'Įtemptos šios savaitės dienos', busyNeeds: (x) => `reikia: ${x}`, normalNumber: 'įprasto žmonių skaičiaus', change: 'Keisti',
  busyDay: 'Įtempta diena', alreadyBusy: 'jau pažymėta kaip įtempta',
  busyExplain: 'Laukiate daugiau svečių? Nurodykite, kiek žmonių reikia kiekvienai darbo vietai. Grafikas parodys, kur suplanuota per mažai, ir galėsite pridėti pamainų prieš siųsdami savaitę darbuotojams. Nepažymėtai dienai lieka įprastas skaičius.',
  firstBusy: 'Pirma įtempta diena', lastBusy: 'Paskutinė įtempta diena',
  busyRangeHint: 'Iš eilės einančioms dienoms taikomi tie patys skaičiai, pvz., nuo penktadienio iki sekmadienio. Vienai dienai abu kartus nurodykite tą pačią datą.',
  normally: (n) => `paprastai ${n}`, peopleNeeded: (st) => `${st}: reikia žmonių`,
  note: 'Pastaba: kodėl įtempta?', notePh: 'pvz., įmonės šventė, 60 svečių',
  copiedFrom: (day) => `Užpildyta pagal paskutinę įtemptą dieną (${day}). Pakeiskite, ką norite, ir išsaugokite.`,
  saveBusy: 'Išsaugoti įtemptas dienas', copyLast: (day) => `Kopijuoti iš paskutinės įtemptos dienos (${day})`, noEarlier: 'Ankstesnės įtemptos dienos dar nėra.', backNormal: 'Grąžinti įprastas dienas',
  gapsTitle: (n) => `Kai kuriomis dienomis suplanuota per mažai žmonių: ${n === 1 ? 'viena darbo vieta' : `${n} ${ltCount(n, 'darbo vieta', 'darbo vietos', 'darbo vietų')}`}`,
  gapsHint: 'Priskirkite žmogui šią darbo vietą ir tinkamą šabloną (Darbuotojų puslapyje) ir sudarykite iš naujo – arba spustelėkite laisvą dieną ir pridėkite pamainą rankiniu būdu.',
  gapLine: (day, have, need, busy) => `${day}: ${have} iš ${need}${busy ? ' (įtempta diena)' : ''}`,
  warningsTitle: 'Įspėjimai', lawProblems: (n) => `${n} ${ltCount(n, 'pažeidimas', 'pažeidimai', 'pažeidimų')} šią savaitę reikia ištaisyti`, infoOnly: 'Taisyti nieko nereikia – tik informacija',
  noWarnings: '✓ Šią savaitę įspėjimų nėra – grafikas atitinka visas taisykles.', monthAvg: 'Mėnesio vidurkis tikrinamas mėnesio pabaigoje.',
  emptyWeekText: (n) => `${n} savaitėje pamainų dar nėra.`,
  emptyHint: 'Užpildykite pagal kiekvieno žmogaus šabloną, patikrinkite, pakeiskite atskiras dienas rankiniu būdu ir išsiųskite darbuotojams.',
  generateN: (n) => `Sudaryti ${n} savaitę`,
  addTitle: 'Pridėti pamainą rankiniu būdu', addHint: 'Prieš išsaugant patikrinama pagal Darbo kodeksą. Nemokama pertrauka nustatoma pagal padalinio nustatymą (šablonų puslapyje).',
  station: 'Darbo vieta', reasonSent: 'Priežastis (ši savaitė jau išsiųsta darbuotojams)', reasonPh: 'pvz., papildomas virėjas dideliam užsakymui', addShift: 'Pridėti pamainą',
  footer: 'Sudarymas užpildo savaitę pagal kiekvieno žmogaus šabloną (braižomas šablonų puslapyje). Atskiras dienas galima pridėti, keisti ar pašalinti rankiniu būdu. „Siųsti darbuotojams“ užfiksuoja, kada darbuotojai buvo informuoti. Kiekviena pamaina tikrinama pagal įstatymą bet kurioms 7 dienoms iš eilės, taip pat per dvi savaites.',

  everyShift: 'Kiekviena pamaina', usualShift: 'Įprasta pamaina',
  unpaidBreak: (h) => `${n1(h)} val. nemokama pertrauka`, noBreak: 'be nemokamos pertraukos', paidHours: (h) => `${n1(h)} apmokamos val.`,
  otherHours: 'kitokios trukmės pamaina rodo savo laiką langelyje',
  todayMark: ' · šiandien', busyMark: 'įtempta diena', closedMark: 'Uždaryta · ', holidayMark: 'Šventė · ',
  holidayClosedTip: 'Valstybinė šventė (DK 123 str.). Šventėmis šis restoranas uždarytas: žr. šablonų puslapį.',
  holidayPayTip: 'Valstybinė šventė (DK 123 str.). Darbas šią dieną apmokamas dvigubai (DK 144 str.).',
  busyTip: (note) => `Įtempta diena${note ? `: ${note}` : ''} – spustelėkite, kad pakeistumėte`, markBusyTip: 'Pažymėti dieną kaip įtemptą (reikia daugiau žmonių)',
  coverageLabel: 'Suplanuota žmonių',
  coverageTip: (filled, needed) => `${filled} iš ${needed} žmonių, kurių tą dieną reikia darbo vietoms${filled < needed ? ': per mažai' : ''}`,
  closedCell: 'uždaryta',
  needsADay: (n) => `reikia ${n} per dieną`,
  nobodyYetRow: 'Dar niekas', needsReplacement: 'reikia pakaitinio', findReplacement: 'Rasti pakaitinį',
  whosOn: (station) => `Kas dirba: ${station}`, sharedTip: 'Diena, kurią dalijasi du žmonės: kas dirba pirmas ir kas perima',
  oneLess: 'vienu žmogumi mažiau', nobodyYet: 'dar niekas', oneLessTip: (span) => `${span}: vienu žmogumi mažiau (patvirtinta)`, nobodyYetTip: (span) => `${span}: dar niekas`,
  wantsExtra: 'nori papildomų pamainų', wantsExtraTip: 'Paprašė papildomų pamainų (Prašymai)', byHand: 'rankiniu būdu', patternTip: (p) => `Šablonas: ${p}`,
  weekName: (name) => ({ 'long week': 'ilgoji savaitė', 'short week': 'trumpoji savaitė' } as Record<string, string>)[name] ?? name,
  archived: 'Archyvuotas', fromBranch: (name) => `iš ${name}`,
  dayOff: 'poilsio diena', sickWord: 'serga', leaveWord: 'atostogos',
  leavesEarly: (t) => `išeina anksčiau ${t}`, comesLate: (t) => `ateina vėliau ${t}`, takesOver: (t) => `perima ${t}`, coversUntil: (t) => `pavaduoja iki ${t}`,
  cantWork: 'negali dirbti', asksCantWork: 'prašo: negali dirbti',
  lentWaiting: (branch) => `paskolintas: ${branch} · laukiama atsakymo`, lentTo: (branch) => `paskolintas: ${branch}`,
  addShiftTip: 'Pridėti pamainą šią dieną', takeLeaveTip: 'Atšaukti atostogas', changeTip: 'Keisti, perkelti ar pašalinti pamainą', clickToChange: 'Spustelėkite, kad pakeistumėte, perkeltumėte ar pašalintumėte pamainą',
  paidTip: (span, breakH, paid) => `${span}${breakH ? `, ${n1(breakH)} val. nemokama pertrauka` : ''}: ${n1(paid)} apmokamos val.`,
  ruleChipTip: (here) => `${here} Spustelėkite, kad pamatytumėte, ką daryti.`,
  noStations: 'Darbo vietų dar nėra. Pridėkite darbo vietas ir darbuotojus Darbuotojų puslapyje ir grįžkite planuoti savaitės.',
  reserveTitle: 'Dar be darbo vietos', reserveSub: '· rezervas, pamainų pagal šabloną nėra',
  legend: ['Pamainos sudaromos pagal kiekvieno žmogaus šabloną (šablonų puslapis)', 'Mėlyna – valstybinė šventė, mokama dvigubai (2×)', 'Oranžinė – serga', 'Gintarinė diena – įtempta, reikia daugiau žmonių', 'Žalias punktyras – pamainoje dar nieko nėra', 'Raudona – įstatymo pažeidimas, spustelėkite, kad pamatytumėte, kaip ištaisyti'],
  legendClick: 'Spustelėkite pamainą, kad ją pakeistumėte, arba poilsio dieną, kad pridėtumėte',
  pay: (rate) => (rate >= 2 ? (rate === 2 ? 'mokama dvigubai (2×)' : `mokama ${rate}×`) : rate === 1.5 ? 'mokama pusantro karto (1,5×)' : rate > 1 ? `mokama ${rate}×` : 'įprastas atlygis'),
  kind: (kind) => (({ cover: 'pavadavimas', lent: 'paskolintas', leave: 'atostogos', sick: 'serga', planned: '' } as Record<string, string>)[kind] ?? kind),

  printTitle: 'DARBO GRAFIKAS', printSub: (company, branch, week, range) => `${company} · ${branch} · ${week} savaitė · ${range}`,
  printBack: 'Atgal į grafiką', printState: (sent) => (sent ? `Išsiųsta darbuotojams ${sent}.` : 'Juodraštis: darbuotojams dar neišsiųsta, gali keistis.'),
  printKey: 'Nurodyta pamainos pradžia ir pabaiga; 2× – mokama dvigubai (valstybinė šventė); „serga“, „atostogos“ – kaip parašyta. Parengta su ShiftLex.',
  printName: 'Darbuotojas', printHours: 'Val.', printed: (at) => `Atspausdinta ${at}`,
};

export const SCHEDULE_TEXTS: Record<Lang, ScheduleTexts> = { en, lt };
export const scheduleTexts = (lang: string | null | undefined): ScheduleTexts => SCHEDULE_TEXTS[lang === 'lt' ? 'lt' : 'en'];
