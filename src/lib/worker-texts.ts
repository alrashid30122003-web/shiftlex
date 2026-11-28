// EVERY text of the worker's pages, in one file: English and Lithuanian side by side. To add Russian later: copy the
// `en` block, translate it, and add it to TEXTS and to the check in the migration (profiles.lang).
// The pages never write a sentence themselves; they ask this file. Plain words only: no rule numbers and no legal
// terms in the main text (the law reference is the small grey line `law…`).
// NOTE: the Lithuanian was written by the developer's assistant and should be read once by a native speaker.
import { isoDow } from './dates';

export type Lang = 'en' | 'lt';
export const LANGS: { code: Lang; label: string }[] = [{ code: 'lt', label: 'LT' }, { code: 'en', label: 'EN' }];
export const isLang = (x: unknown): x is Lang => x === 'en' || x === 'lt';

const n1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const parts = (iso: string) => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)), wd: isoDow(iso) - 1 });

const EN_WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const EN_WD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const EN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LT_WD = ['Pr', 'An', 'Tr', 'Kt', 'Pn', 'Št', 'Sk'];
const LT_WD_LONG = ['pirmadienis', 'antradienis', 'trečiadienis', 'ketvirtadienis', 'penktadienis', 'šeštadienis', 'sekmadienis'];
// the same days as the time when something happens ("dirbti ketvirtadienį"), not as the name of the day
const LT_WD_WHEN = ['pirmadienį', 'antradienį', 'trečiadienį', 'ketvirtadienį', 'penktadienį', 'šeštadienį', 'sekmadienį'];
const LT_MON_GEN = ['sausio', 'vasario', 'kovo', 'balandžio', 'gegužės', 'birželio', 'liepos', 'rugpjūčio', 'rugsėjo', 'spalio', 'lapkričio', 'gruodžio'];
const LT_MONTH = ['Sausis', 'Vasaris', 'Kovas', 'Balandis', 'Gegužė', 'Birželis', 'Liepa', 'Rugpjūtis', 'Rugsėjis', 'Spalis', 'Lapkritis', 'Gruodis'];
// the public holidays of src/lib/dates.ts, by their English name
const LT_HOLIDAYS: Record<string, string> = {
  'New Year’s Day': 'Naujieji metai', 'Day of Restoration of the State': 'Valstybės atkūrimo diena', 'Day of Restoration of Independence': 'Nepriklausomybės atkūrimo diena',
  'Labour Day': 'Tarptautinė darbo diena', 'St John’s Day (Joninės)': 'Joninės (Rasos)', 'Statehood Day': 'Valstybės diena', 'Assumption Day (Žolinė)': 'Žolinė',
  'All Saints’ Day': 'Visų Šventųjų diena', 'All Souls’ Day (Vėlinės)': 'Vėlinės', 'Christmas Eve': 'Kūčios', 'Christmas Day': 'Kalėdos', 'Second day of Christmas': 'Antra Kalėdų diena',
  'Easter Sunday': 'Velykos', 'Easter Monday': 'Antra Velykų diena', 'Mother’s Day': 'Motinos diena', 'Father’s Day': 'Tėvo diena',
};

const en = {
  lang: 'en' as Lang,
  // dates
  day: (iso: string) => { const p = parts(iso); return `${EN_WD[p.wd]} ${p.d} ${EN_MON[p.m]}`; },                 // Fri 30 Oct
  dayShort: (iso: string) => { const p = parts(iso); return `${EN_WD[p.wd]} ${p.d}${p.d === 1 ? ' ' + EN_MON[p.m] : ''}`; },   // Fri 30
  dayLong: (iso: string) => { const p = parts(iso); return `${EN_WD_LONG[p.wd]} ${p.d} ${EN_MONTH[p.m]}`; },       // Friday 30 October
  dayWhen: (iso: string) => { const p = parts(iso); return `${EN_WD_LONG[p.wd]} ${p.d} ${EN_MONTH[p.m]}`; },       // (work) Friday 30 October
  dateOnly: (iso: string) => { const p = parts(iso); return `${p.d} ${EN_MON[p.m]}`; },                             // 30 Oct
  dateYear: (iso: string) => { const p = parts(iso); return `${p.d} ${EN_MON[p.m]} ${p.y}`; },                      // 30 Oct 2026
  range: (a: string, b: string) => { const p = parts(a), r = parts(b); return a === b ? `${p.d} ${EN_MON[p.m]} ${p.y}` : `${p.d} ${EN_MON[p.m]} – ${r.d} ${EN_MON[r.m]} ${r.y}`; },
  month: (ym: string) => EN_MONTH[Number(ym.slice(5, 7)) - 1],
  holiday: (name: string) => name,
  hours: (h: number) => `${n1(h)} h`,
  days: (n: number) => `${n1(n)} day${n === 1 ? '' : 's'}`,

  // menu
  navWeek: 'My week', navPapers: 'My papers', navHoliday: 'Holiday', navInbox: 'Inbox', navRules: 'Rules',
  navRequests: 'Requests', navDocuments: 'Documents', navLabel: 'Sections', askBtn: 'Ask',
  newCount: (n: number) => `${n} new`,
  requestsHint: 'Ask for holiday, or to leave early or come late one day. Your manager answers here and in Inbox.',
  back: '← My week', cancel: 'Cancel', open: 'Open', notSaved: (why: string) => `Not saved: ${why}`,
  languageLabel: 'Language',

  // the first card
  nextNow: 'You are at work now', nextToday: 'Your shift today', nextTomorrow: 'Your next shift · tomorrow', next: 'Your next shift',
  nothingPlanned: 'Nothing planned yet', nothingPlannedHint: 'When your manager sends the next week, your shift shows here.',
  elsewhere: (restaurant: string) => `in ${restaurant}, not your own restaurant`,
  changedBy: (who: string, on: string) => `Changed by ${who} on ${on}`,
  notPlannedAnyMore: 'you are not planned on this day any more',
  showThatWeek: 'Show that week',

  // sick
  sickButton: 'I’m sick',
  sickTitle: 'Which days are you sick?',
  sickHint: 'Tick the days. If you are still sick later, you can add more days.',
  sickSend: 'Tell my manager',
  sickNoShifts: 'You have no shifts in the next days, so there is nothing to report.',
  sickDone: 'Your manager has been told. You don’t need to call anyone. Nobody else sees why.',
  sickDoctor: 'For sick pay you need a sick-leave certificate from your doctor.',
  sickPick: 'Tick at least one day.',

  // offers
  offerHead: (until: string) => `Shift offer · reply by ${until}`,
  today: 'today', on: (day: string) => `on ${day}`,
  canYouDo: (day: string, time: string, station: string, where: string | null) => `Can you do ${day}, ${time}, at the ${station}${where ? ` in ${where}` : ''}?`,
  canYouWork: (day: string, time: string, station: string, where: string | null) => `Can you work ${day}, ${time}, at the ${station}${where ? ` in ${where}` : ''}?`,
  takeoverDouble: 'It’s your rest day, so double pay.', takeoverNormal: 'It was planned in time, so normal pay.',
  takeOverFrom: (name: string) => `You would take over from ${name}.`,
  otherRestaurant: (name: string) => `${name} is another restaurant of the group, not your own; your manager agreed that you may help there.`,
  dayOffSo: 'It is your day off, so it is',
  consent: 'By accepting I agree in writing to work this extra shift on my day off.',
  accept: 'Accept', decline: 'Decline',
  sayingNo: 'Saying no is fine and is never counted against you.',
  noOffers: 'No offers waiting. If your manager needs an extra hand, the question shows up here.',
  offerClosed: 'This offer is no longer open.',
  offerCannot: (why: string) => `You cannot take this shift. ${why}`,
  offerAccepted: 'Thank you! The shift is yours. Your manager has been told.',
  offerDeclined: 'Declined. That is completely fine — it is never counted against you.',
  offerExpired: 'Sorry, this offer has expired.',

  // the week
  week: (n: number, range: string) => `Week ${n} · ${range}`,
  thisWeekHours: (h: number, now: boolean) => `${n1(h)} h${now ? ' this week' : ''}`,
  todayMark: ' · today', dayOff: 'Day off', sick: 'sick', holidayDay: 'holiday',
  publicHoliday: (name: string) => `Public holiday: ${name}`, closed: ' · the restaurant is closed',
  youLeaveEarly: 'you leave early', youComeLate: 'you come late',
  nobodyTakesOver: ', nobody needs to take over',
  takesOverAt: (name: string, at: string) => `, ${name} takes over at ${at}`,
  worksUntil: (name: string, at: string) => `, ${name} works until ${at}`,
  managerArranges: ', your manager is arranging the rest',
  askedTo: (leave: boolean, at: string) => `You asked to ${leave ? 'leave' : 'start'} at ${at} · waiting for an answer`,
  youTakeOverFrom: (name: string) => `you take over from ${name}`,
  kind: (kind: string) => ({ cover: 'extra shift', lent: 'helping another restaurant' } as Record<string, string>)[kind] ?? '',
  pay: (rate: number): string => (rate >= 2 ? 'double pay' : rate > 1 ? 'extra pay' : 'normal pay'),
  why: 'Why?',
  whyHoliday: (day: string, name: string) => `${day} is a public holiday (${name}).`,
  whyDayOff: 'You agreed to work on your day off.',
  whyOther: 'Your manager set extra pay for this shift.',
  lawPay: 'Labour Code Art. 144',
  prevWeek: (n: number) => `← Week ${n}`, nextWeek: (n: number) => `Week ${n} →`, thisWeek: 'This week', thisWeekMark: ' · this week',

  // the month
  monthSoFar: (month: string, h: number, double: number) => (double > 0 ? `${month} so far: ${n1(h)} h, of which ${n1(double)} h double pay.` : `${month} so far: ${n1(h)} h.`),
  monthStillPlanned: (h: number) => `Still planned this month: ${n1(h)} h.`,
  monthNote: 'Hours are counted without unpaid breaks. The pay itself is worked out by the accountant.',

  // requests
  requests: 'Requests', leaveEarlyBtn: 'Leave early or come late', holidayBtn: 'Ask for holiday', papersBtn: 'My papers',
  stillOwe: (h: string) => `You still owe ${h} this month. Your manager will pick a day with you.`,
  noComingShifts: 'You have no coming shifts to change. When your next week is planned, you can ask here.',
  noRequests: 'No requests yet. Need to leave early or come late one day? Ask here — you don’t need to find anyone to replace you.',
  leaveAt: (leave: boolean, at: string, day: string) => `${leave ? 'Leave' : 'Start'} at ${at} on ${day}`,
  waitingAnswer: 'Waiting for your manager’s answer.',
  saidNo: (why: string | null) => `Your manager said no${why ? `: “${why}”` : '.'}`,
  saidYes: 'Yes.', yesNobody: 'Nobody needs to take over.', yesTaker: (name: string) => `${name} takes the other hours.`, yesArranging: 'Your manager is arranging the other hours.',
  onlyYours: 'You only see your own shifts, pay and papers. Messages from your manager are in Inbox.',
  requestSent: (manager: string) => `Sent to ${manager}. You’ll get an answer here.`, notSent: (why: string) => `Not sent. ${why}`,

  // the form "leave early or come late"
  lfWhich: 'Which shift?', lfLeave: 'I need to leave at', lfLate: 'I can only start at',
  lfInside: (start: string, end: string) => `Choose a time inside your shift, between ${start} and ${end}.`,
  lfMissing: 'What happens to the missing hours?',
  lfChoices: { unpaid: 'Don’t pay me for them (most people choose this)', holiday: 'Take them from my holiday days', makeup: 'I’ll work them another day this month' },
  lfSend: 'Send request',
  lfSummary: null as null | ((leave: boolean, at: string, start: string, end: string) => string),   // English: the long summary of src/lib/leave.ts

  // ---------- the Requests page: five kinds, one list (25 Nov 2026) ----------
  sentTo: (manager: string) => `Sent to ${manager}. You’ll get the answer here and in Inbox.`,
  sentSwap: (colleague: string, manager: string) => `Sent to ${colleague} first, then to ${manager}. You’ll get the answer here and in Inbox.`,
  writtenMade: 'The written request was made for you.',
  askWhat: 'What would you like to ask?',
  kHoliday: 'Holiday', kLeave: 'Leave early or come late', kSwap: 'Swap a shift', kDays: 'Days I can’t work', kData: 'Certificate or my details',
  paidHoliday: 'Paid holiday', paidHint: 'uses your holiday days', unpaidDayOff: 'Unpaid day off', unpaidHint: 'no pay; your holiday days stay',
  usesLine: (x: number, left: number) => `This uses ${x} of your days · ${n1(left)} left after`,
  unpaidLine: (x: number, left: number) => `${x} working day${x === 1 ? '' : 's'} without pay · your ${n1(left)} holiday days stay`,
  swapHow: 'First your colleague says yes, then ShiftLex checks the work-time rules for both of you, then your manager decides.',
  swapMine: 'My shift (my colleague takes it)', swapWho: 'Colleague', swapTheirs: 'Their shift (I take it)', swapPick: 'Choose…',
  swapLine: (mine: string, theirs: string, name: string) => `You would work ${theirs} instead of ${mine}; ${name} would work ${mine}.`,
  swapNoMine: 'You have no coming shifts to swap.', swapNoOne: 'Nobody who works at your station has coming shifts to swap with.',
  swapSend: 'Ask to swap',
  incomingTitle: (name: string) => `${name} asks to swap a shift with you`,
  incomingLine: (name: string, youWork: string, theyWork: string) => `You would work ${youWork}; ${name} would work your ${theyWork}.`,
  swapAccepted: 'Thank you. ShiftLex checks the work-time rules now; then your manager decides.',
  swapBroken: 'You both agree, but the swap would break a work-time rule, so it stops here:',
  swapDeclined: 'Declined. That is completely fine — it is never counted against you.',
  daysFrom: 'First day', daysTo: 'Last day', daysReason: 'Reason (optional)', daysReasonHint: 'Only your manager sees it.',
  daysExtra: 'I’d like extra shifts on other days', daysSend: 'Send',
  dataWhat: 'What do you need?', dCertificate: 'A work certificate', dBank: 'Change my bank account', dPhone: 'Change my phone number', dAddress: 'Change my address',
  dNow: (v: string) => `Now: ${v}`, dNoneYet: 'Now: not given yet', dPurpose: 'What is it for? (optional)', dNew: 'New',
  dBankHint: 'Your IBAN, e.g. LT12 3456 …', dSavedWhen: 'It is saved when your manager confirms.', dSend: 'Send',
  myAll: 'My requests', noneYet: 'No requests yet.',
  lHoliday: (paid: boolean): string => (paid ? 'Holiday' : 'Unpaid days off'), lSwap: (name: string) => `Swap with ${name}`, lSwapFrom: (name: string) => `${name} asked you to swap`,
  lDays: 'Days I can’t work', lData: (k: string) => ({ certificate: 'Work certificate', bank_account: 'New bank account', phone: 'New phone number', address: 'New address' } as Record<string, string>)[k] ?? k,
  sAsked: (name: string) => `waiting for ${name}`, sDeclined: (name: string) => `${name} said no`, sChecking: 'checking the rules',
  sBroken: 'not possible', sWaiting: 'waiting for your manager', sApproved: 'approved', sRefused: 'your manager said no',
  wantsExtraNote: 'you’d like extra shifts on other days', certificateReady: 'the certificate is in Documents',
  certTitle: 'Work certificates',
  reqErrors: {
    'swap:worker': 'Only a worker can ask for a swap.', 'swap:mine': 'Choose one of your own coming shifts.', 'swap:theirs': 'Choose one of your colleague’s coming shifts.',
    'swap:past': 'One of the shifts is in the past.', 'swap:open': 'One of these shifts is already in a swap that is not answered yet.',
    'days:worker': 'Only a worker can send this.', 'days:order': 'Choose the first and the last day.', 'days:past': 'The first day is in the past.',
    'days:long': 'Please send at most two months at a time.', 'days:overlap': 'You already sent some of these days.',
    'data:worker': 'Only a worker can send this.', 'data:kind': 'Choose what you need.', 'data:phone': 'Write a phone number, e.g. +370 600 00000.',
    'data:iban': 'This is not a correct bank account number (IBAN). Check the digits.', 'data:address': 'Write the whole address (5–200 letters).',
    'data:open': 'You already asked for this; wait for the answer first.',
  } as Record<string, string>,

  // ---------- Inbox: one list, one action per message (25 Nov 2026) ----------
  inboxEmpty: (sms: boolean, email: boolean): string => `No messages. When your shifts change, you’ll see it here${sms ? ' and get an SMS' : email ? ' and get an e-mail' : ''}.`,
  markAll: 'Mark all as read',
  answerBy: (when: string) => `Answer by ${when}`,
  aAcknowledge: 'Acknowledged', aSeeWeek: 'See my week', aUpload: 'Upload new one', aOk: 'OK',
  did: (action: string, when: string): string => ({ accepted: `You accepted at ${when}`, declined: `You declined at ${when}`, acknowledged: `You acknowledged at ${when}`,
    week: `You opened your week at ${when}`, upload: `You opened the upload at ${when}`, ok: `You marked it OK at ${when}` } as Record<string, string>)[action] ?? when,
  offerGone: 'This offer is no longer open.', questionGone: 'This question was answered already.',
  reachLink: 'How we reach you', reachTitle: 'How we reach you',
  reachSms: 'Text messages (SMS)', reachEmail: 'E-mail (“a message is waiting”)', reachOn: 'On', reachOff: 'Off',
  reachNight: 'At night (22:00–08:00) we wait until morning, unless it’s urgent.',
  reachAlways: 'Every message is always here in Inbox, whatever you choose.',
  reachSave: 'Save', reachSaved: 'Saved.',

  // ---------- Documents: job, checklist, My records (25 Nov 2026) ----------
  jobName: (job: string): string => ({ cook: 'Cook', dishwasher: 'Dishwasher', bartender: 'Bartender', administrator: 'Administrator' } as Record<string, string>)[job] ?? 'Staff',
  jobLine: (job: string, station: string | null) => (station ? `${job} · ${station} station` : job),
  contractUpdated: 'Your contract was updated',
  needTitle: 'What you need for work',
  itemName: (k: string): string => ({ contract: 'Contract', health: 'Health check', hygiene: 'Hygiene certificate', first_aid: 'First-aid certificate', safety: 'Safety briefing', permit: 'Residence permit' } as Record<string, string>)[k] ?? k,
  stValid: (date: string | null) => (date ? `✔ Valid until ${date}` : '✔ Valid'),
  stSoon: (n: number) => (n === 0 ? '⚠ Expires today' : `⚠ Expires in ${n} day${n === 1 ? '' : 's'}`),
  stMissing: '✘ Missing', stExpired: (n: number) => `✘ Expired ${n} day${n === 1 ? '' : 's'} ago`,
  // the health check and the safety briefing are due, not expiring
  stDue: (n: number) => (n === 0 ? '⚠ Due today' : `⚠ Due in ${n} day${n === 1 ? '' : 's'}`), stOverdue: (n: number) => `✘ Overdue by ${n} day${n === 1 ? '' : 's'}`,
  missingPhoto: 'Missing. Take a photo of your certificate and enter the date it expires.',
  missingBy: (k: string): string => ({ contract: 'Missing. Your manager adds it.', health: 'Missing. Your manager enters it after your health check.',
    safety: 'Missing. Your manager enters the date of your safety briefing.' } as Record<string, string>)[k] ?? 'Missing.',
  expiredPhoto: 'Take a photo of the new one and enter the date it expires.',
  doneNext: (done: string | null, next: string) => (done ? `Done on ${done} · next by ${next}` : `Next by ${next}`),
  e048: 'Filed electronically by the doctor (form E048) — nothing to upload.',
  briefingBy: 'Given by your manager at work — nothing to upload.',
  remindOn: (date: string) => `We’ll remind you on ${date}`,
  contractOnFile: 'Signed contract on file',
  recordsTitle: 'My records', rOffers: 'Extra shifts I accepted', rSwaps: 'Swaps', rLent: 'Hours in other restaurants', rMonths: 'Hours by month', rNone: 'Nothing yet.',
  rOffer: (day: string, time: string, pay: string) => `${day} · ${time} · ${pay}`,
  rSwap: (gave: string, took: string, name: string) => `Gave ${gave} to ${name}, took ${took}`,
  rLentLine: (day: string, where: string, h: string) => `${day} · ${where} · ${h}`,
  monthLine: (month: string, h: number, double: number) => `${month}: ${n1(h)} h${double ? `, ${n1(double)} h double pay` : ''}`,
  printRecords: 'Print / save PDF', printHint: 'In the print window choose “Save as PDF” to get a file.', recordsFor: (name: string, code: string, at: string) => `${name} (${code}) · made ${at}`,
  filesPrivate: 'Only you and your managers can open these files. Every view is logged.',
  whoOpened: 'Who opened your files', noViews: 'Nobody yet.',

  // first visit
  guideTitle: 'Welcome — three things to know', guideGotIt: 'Got it', guideOf: (i: number) => `${i} of 3`,
  guide: [
    { title: 'Your next shift is on top', text: 'Below it is your week. The arrows under the week show other weeks.' },
    { title: 'Offers: accept or decline, no reason needed', text: 'An extra shift is always a question, never an order. Saying no is never counted against you.' },
    { title: 'Sick, holiday, papers?', text: 'Press “I’m sick” on the green card. Holiday and leaving early are under Requests, your contract under Documents (the tabs at the bottom).' },
  ],

  // my papers
  papersTitle: 'My documents',
  contract: 'My contract', contractNone: 'Your contract is not here yet. Your manager adds it.',
  job: 'Job', started: 'Started', hoursLine: 'Hours', type: 'Type',
  notEntered: 'not entered yet',
  hoursAverage: (pattern: string | null, avg: number | null) => [pattern, avg ? `${n1(avg)} h a week on average` : null].filter(Boolean).join(', ') || 'not entered yet',
  permanent: 'permanent', fixedUntil: (day: string | null) => (day ? `fixed-term, until ${day}` : 'fixed-term'),
  openContract: 'Open contract', addedOn: (day: string) => `added ${day}`,
  pleaseRead: 'New — please read it', iveRead: 'I’ve read it', readOn: (day: string) => `You read it on ${day}.`,
  readSaved: 'Thank you. The time was saved.',
  olderContracts: 'Earlier versions',
  documents: 'My certificates',
  paper: (kind: string) => ({ hygiene: 'hygiene certificate', health: 'health check', permit: 'residence permit', first_aid: 'first-aid certificate', safety: 'safety briefing' } as Record<string, string>)[kind] ?? kind,
  paperExpiresIn: (what: string, days: number) => `Your ${what} expires in ${days} day${days === 1 ? '' : 's'} — upload the new one here`,
  paperExpiresToday: (what: string) => `Your ${what} expires today — upload the new one here`,
  paperExpired: (what: string, days: number) => `Your ${what} ran out ${days} day${days === 1 ? '' : 's'} ago — upload the new one here`,
  paperFine: (what: string, day: string) => `Your ${what} is fine until ${day}`,
  paperNoDate: (what: string) => `Your ${what}: no date yet — add a photo and its last day`,
  seePhoto: 'See the file', uploadNew: 'Add a new one',
  takePhoto: 'Take a photo or choose a file', validUntil: 'Valid until (the last day written on it)', sendPaper: 'Save',
  paperSaved: 'Saved. Your manager has been told and will check it.',
  paperNeedsBoth: 'Choose a photo and the last day it is valid.',
  tooBig: 'The file is too big (8 MB at most). Take the photo again in lower quality.',
  papersPrivate: 'Only you, your manager and the general manager can see these papers.',

  // holiday
  holidayTitle: 'Holiday',
  daysLeft: (n: number, year: number) => `You have ${n1(n)} day${n === 1 ? '' : 's'} left in ${year}`,
  daysOf: (total: number, used: number, waiting: number) => `${n1(total)} a year · ${n1(used)} used${waiting ? ` · ${n1(waiting)} waiting for an answer` : ''}`,
  askHoliday: 'Ask for holiday', firstDay: 'First day', lastDay: 'Last day',
  thisUses: (x: number) => `This uses ${x} of your days (only your working days count).`,
  usesNone: 'You have no planned working days between these dates. If the schedule for them is not made yet, ask again when it is.',
  afterThat: (n: number) => `After that you have ${n1(n)} left.`,
  notEnough: (x: number, left: number) => `This needs ${x} days, but you have only ${n1(left)} left.`,
  sendHoliday: 'Send', holidaySent: 'Sent to your manager. The written request was made for you. You’ll get the answer in Inbox.',
  myRequests: 'My holiday requests', noHolidayYet: 'No holiday requests yet.',
  hWaiting: 'waiting for an answer', hApproved: 'approved', hRefused: 'your manager said no',
  hReason: (why: string) => `Reason: ${why}`,
  writtenRequest: 'the written request',
  workingDays: (n: number) => `${n} working day${n === 1 ? '' : 's'}`,
  holidayErrors: {
    worker: 'Only a worker can ask for holiday.', order: 'Choose the first and the last day.', past: 'The first day is in the past.',
    long: 'Please ask for at most two months at a time.', year: 'Please ask separately for each year.',
    overlap: 'You already asked for some of these days.', none: 'You have no planned working days between these dates.',
  } as Record<string, string>,
  lawHoliday: 'Labour Code Art. 126–128',
};
export type Texts = typeof en;

const ltDays = (n: number) => `${n1(n)} d.`;
const lt: Texts = {
  lang: 'lt',
  day: (iso) => { const p = parts(iso); return `${LT_WD[p.wd]}, ${LT_MON_GEN[p.m]} ${p.d} d.`; },                  // Pn, spalio 30 d.
  dayShort: (iso) => { const p = parts(iso); return `${LT_WD[p.wd]} ${p.d}${p.d === 1 ? ' ' + LT_MON_GEN[p.m].slice(0, 3) + '.' : ''}`; },
  dayLong: (iso) => { const p = parts(iso); return `${LT_WD_LONG[p.wd]}, ${LT_MON_GEN[p.m]} ${p.d} d.`; },
  dayWhen: (iso) => { const p = parts(iso); return `${LT_WD_WHEN[p.wd]}, ${LT_MON_GEN[p.m]} ${p.d} d.`; },        // (dirbti) penktadienį, spalio 30 d.
  dateOnly: (iso) => { const p = parts(iso); return `${LT_MON_GEN[p.m]} ${p.d} d.`; },
  dateYear: (iso) => { const p = parts(iso); return `${p.y} m. ${LT_MON_GEN[p.m]} ${p.d} d.`; },                   // 2026 m. spalio 30 d.
  range: (a, b) => { const p = parts(a), r = parts(b); return a === b ? `${p.y} m. ${LT_MON_GEN[p.m]} ${p.d} d.` : `${p.y} m. ${LT_MON_GEN[p.m]} ${p.d} d. – ${LT_MON_GEN[r.m]} ${r.d} d.`; },
  month: (ym) => LT_MONTH[Number(ym.slice(5, 7)) - 1],
  holiday: (name) => LT_HOLIDAYS[name] ?? name,
  hours: (h) => `${n1(h)} val.`,
  days: ltDays,

  navWeek: 'Mano savaitė', navPapers: 'Mano dokumentai', navHoliday: 'Atostogos', navInbox: 'Pranešimai', navRules: 'Taisyklės',
  navRequests: 'Prašymai', navDocuments: 'Dokumentai', navLabel: 'Skiltys', askBtn: 'Prašyti',
  newCount: (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'naujas' : n % 10 >= 2 && (n % 100 < 10 || n % 100 > 20) ? 'nauji' : 'naujų'}`,
  requestsHint: 'Prašykite atostogų arba leidimo vieną dieną išeiti anksčiau ar ateiti vėliau. Vadovas atsakys čia ir skiltyje „Pranešimai“.',
  back: '← Mano savaitė', cancel: 'Atšaukti', open: 'Atidaryti', notSaved: (why) => `Neišsaugota: ${why}`,
  languageLabel: 'Kalba',

  nextNow: 'Dabar esate darbe', nextToday: 'Jūsų pamaina šiandien', nextTomorrow: 'Kita pamaina · rytoj', next: 'Kita pamaina',
  nothingPlanned: 'Kol kas nieko nesuplanuota', nothingPlannedHint: 'Kai vadovas išsiųs kitos savaitės grafiką, pamaina bus rodoma čia.',
  elsewhere: (restaurant) => `restorane „${restaurant}“ – ne Jūsų restorane`,
  changedBy: (who, on) => `Pakeitė ${who}, ${on}`,
  notPlannedAnyMore: 'šią dieną nebedirbate',
  showThatWeek: 'Rodyti tą savaitę',

  sickButton: 'Sergu',
  sickTitle: 'Kuriomis dienomis sergate?',
  sickHint: 'Pažymėkite dienas. Jei sirgsite ilgiau, vėliau galėsite pridėti daugiau dienų.',
  sickSend: 'Pranešti vadovui',
  sickNoShifts: 'Artimiausiomis dienomis pamainų neturite, todėl pranešti nereikia.',
  sickDone: 'Vadovui pranešta. Niekam skambinti nereikia. Priežasties niekas kitas nemato.',
  sickDoctor: 'Kad gautumėte ligos išmoką, reikia gydytojo išduoto nedarbingumo pažymėjimo.',
  sickPick: 'Pažymėkite bent vieną dieną.',

  offerHead: (until) => `Pamainos pasiūlymas · atsakykite iki ${until}`,
  today: 'šiandien', on: (day) => day,
  canYouDo: (day, time, station, where) => `Ar galite dirbti ${day}, ${time}, vietoje „${station}“${where ? ` (restoranas „${where}“)` : ''}?`,
  canYouWork: (day, time, station, where) => `Ar galite dirbti ${day}, ${time}, vietoje „${station}“${where ? ` (restoranas „${where}“)` : ''}?`,
  takeoverDouble: 'Tai Jūsų poilsio diena, todėl mokama dvigubai.', takeoverNormal: 'Suplanuota laiku, todėl mokama įprastai.',
  takeOverFrom: (name) => `Perimtumėte pamainą iš kolegos (${name}).`,
  otherRestaurant: (name) => `„${name}“ yra kitas grupės restoranas, ne Jūsų; Jūsų vadovas sutiko, kad galite ten padėti.`,
  dayOffSo: 'Tai Jūsų laisva diena, todėl mokama taip:',
  consent: 'Priimdamas (-a) raštu sutinku dirbti šią papildomą pamainą savo laisvą dieną.',
  accept: 'Sutinku', decline: 'Atsisakau',
  sayingNo: 'Atsisakyti galima – tai niekada nevertinama prieš Jus.',
  noOffers: 'Pasiūlymų nėra. Jei vadovui prireiks pagalbos, klausimas atsiras čia.',
  offerClosed: 'Šis pasiūlymas nebegalioja.',
  offerCannot: (why) => `Šios pamainos priimti negalite. ${why}`,
  offerAccepted: 'Ačiū! Pamaina Jūsų. Vadovui pranešta.',
  offerDeclined: 'Atsisakyta. Viskas gerai – tai niekada nevertinama prieš Jus.',
  offerExpired: 'Deja, šis pasiūlymas nebegalioja.',

  week: (n, range) => `${n} savaitė · ${range}`,
  thisWeekHours: (h, now) => `${n1(h)} val.${now ? ' šią savaitę' : ''}`,
  todayMark: ' · šiandien', dayOff: 'Laisva diena', sick: 'liga', holidayDay: 'atostogos',
  publicHoliday: (name) => `Šventinė diena: ${name}`, closed: ' · restoranas nedirba',
  youLeaveEarly: 'išeinate anksčiau', youComeLate: 'ateinate vėliau',
  nobodyTakesOver: ', pakeisti nereikia',
  takesOverAt: (name, at) => `, nuo ${at} dirba ${name}`,
  worksUntil: (name, at) => `, iki ${at} dirba ${name}`,
  managerArranges: ', likusias valandas tvarko vadovas',
  askedTo: (leave, at) => `Prašėte ${leave ? 'išeiti' : 'pradėti'} ${at} · laukiama atsakymo`,
  youTakeOverFrom: (name) => `perimate iš kolegos (${name})`,
  kind: (kind) => ({ cover: 'papildoma pamaina', lent: 'pagalba kitam restoranui' } as Record<string, string>)[kind] ?? '',
  pay: (rate) => (rate >= 2 ? 'dvigubas užmokestis' : rate > 1 ? 'padidintas užmokestis' : 'įprastas užmokestis'),
  why: 'Kodėl?',
  whyHoliday: (day, name) => `${day} yra šventinė diena (${name}).`,
  whyDayOff: 'Sutikote dirbti savo laisvą dieną.',
  whyOther: 'Vadovas šiai pamainai nustatė padidintą užmokestį.',
  lawPay: 'Darbo kodekso 144 str.',
  prevWeek: (n) => `← ${n} sav.`, nextWeek: (n) => `${n} sav. →`, thisWeek: 'Ši savaitė', thisWeekMark: ' · ši savaitė',

  monthSoFar: (month, h, double) => (double > 0 ? `${month} iki šiol: ${n1(h)} val., iš jų ${n1(double)} val. mokama dvigubai.` : `${month} iki šiol: ${n1(h)} val.`),
  monthStillPlanned: (h) => `Šį mėnesį dar suplanuota: ${n1(h)} val.`,
  monthNote: 'Valandos skaičiuojamos be neapmokamų pertraukų. Patį užmokestį apskaičiuoja buhalterija.',

  requests: 'Prašymai', leaveEarlyBtn: 'Išeiti anksčiau arba ateiti vėliau', holidayBtn: 'Prašyti atostogų', papersBtn: 'Mano dokumentai',
  stillOwe: (h) => `Šį mėnesį dar turite atidirbti: ${h}. Dieną parinks vadovas kartu su Jumis.`,
  noComingShifts: 'Neturite būsimų pamainų, kurias būtų galima keisti. Kai bus suplanuota kita savaitė, galėsite prašyti čia.',
  noRequests: 'Prašymų dar nėra. Reikia vieną dieną išeiti anksčiau ar ateiti vėliau? Paprašykite čia – pakaitos ieškoti nereikia.',
  leaveAt: (leave, at, day) => `${leave ? 'Išeiti' : 'Pradėti'} ${at}, ${day}`,
  waitingAnswer: 'Laukiama vadovo atsakymo.',
  saidNo: (why) => `Vadovas nesutiko${why ? `: „${why}“` : '.'}`,
  saidYes: 'Sutikta.', yesNobody: 'Pakeisti nereikia.', yesTaker: (name) => `Likusias valandas dirbs ${name}.`, yesArranging: 'Likusias valandas tvarko vadovas.',
  onlyYours: 'Matote tik savo pamainas, užmokestį ir dokumentus. Vadovo žinutės yra skiltyje „Pranešimai“.',
  requestSent: (manager) => `Išsiųsta (${manager}). Atsakymą gausite čia.`, notSent: (why) => `Neišsiųsta. ${why}`,

  lfWhich: 'Kuri pamaina?', lfLeave: 'Turiu išeiti', lfLate: 'Galiu pradėti tik',
  lfInside: (start, end) => `Pasirinkite laiką savo pamainos metu, tarp ${start} ir ${end}.`,
  lfMissing: 'Kaip elgtis su neišdirbtomis valandomis?',
  lfChoices: { unpaid: 'Už jas nemokėti (dažniausias pasirinkimas)', holiday: 'Išskaičiuoti iš mano atostogų dienų', makeup: 'Atidirbsiu kitą šio mėnesio dieną' },
  lfSend: 'Siųsti prašymą',
  lfSummary: (leave, at, start, end) => (leave ? `Dirbsite ${start}–${at}. Likusias valandas iki ${end} sutvarkys vadovas.` : `Dirbsite ${at}–${end}. Valandas nuo ${start} sutvarkys vadovas.`),

  sentTo: (manager) => `Išsiųsta: ${manager}. Atsakymą gausite čia ir skiltyje „Pranešimai“.`,
  sentSwap: (colleague, manager) => `Išsiųsta pirmiausia ${colleague}, paskui ${manager}. Atsakymą gausite čia ir skiltyje „Pranešimai“.`,
  writtenMade: 'Prašymas raštu parengtas už Jus.',
  askWhat: 'Ko norėtumėte paprašyti?',
  kHoliday: 'Atostogos', kLeave: 'Išeiti anksčiau arba ateiti vėliau', kSwap: 'Apsikeisti pamaina', kDays: 'Dienos, kai negaliu dirbti', kData: 'Pažyma arba mano duomenys',
  paidHoliday: 'Apmokamos atostogos', paidHint: 'naudojamos Jūsų atostogų dienos', unpaidDayOff: 'Nemokama laisva diena', unpaidHint: 'be užmokesčio; atostogų dienos nesikeičia',
  usesLine: (x, left) => `Tam reikės ${x} Jūsų atostogų d. · po to liks ${n1(left)}`,
  unpaidLine: (x, left) => `${x} darbo d. be užmokesčio · Jūsų ${n1(left)} atostogų d. nesikeičia`,
  swapHow: 'Pirmiausia sutinka kolega, tada ShiftLex patikrina darbo laiko taisykles abiem, tada sprendžia vadovas.',
  swapMine: 'Mano pamaina (ją perima kolega)', swapWho: 'Kolega', swapTheirs: 'Kolegos pamaina (ją perimu aš)', swapPick: 'Pasirinkite…',
  swapLine: (mine, theirs, name) => `Jūs dirbtumėte ${theirs} vietoje ${mine}; ${name} dirbtų ${mine}${mine.endsWith('.') ? '' : '.'}`,   // a date already ends with "d."
  swapNoMine: 'Neturite būsimų pamainų, kuriomis galėtumėte keistis.', swapNoOne: 'Nė vienas Jūsų darbo vietos kolega neturi būsimų pamainų, kuriomis galėtumėte keistis.',
  swapSend: 'Siūlyti apsikeisti',
  incomingTitle: (name) => `${name} siūlo apsikeisti pamainomis`,
  incomingLine: (name, youWork, theyWork) => `Jūs dirbtumėte ${youWork}; ${name} dirbtų Jūsų ${theyWork}.`,
  swapAccepted: 'Ačiū. ShiftLex dabar tikrina darbo laiko taisykles; paskui sprendžia vadovas.',
  swapBroken: 'Abu sutinkate, bet pasikeitus būtų pažeista darbo laiko taisyklė, todėl prašymas sustabdytas:',
  swapDeclined: 'Atsisakyta. Viskas gerai – tai niekada nevertinama prieš Jus.',
  daysFrom: 'Pirma diena', daysTo: 'Paskutinė diena', daysReason: 'Priežastis (nebūtina)', daysReasonHint: 'Ją mato tik Jūsų vadovas.',
  daysExtra: 'Kitomis dienomis norėčiau papildomų pamainų', daysSend: 'Siųsti',
  dataWhat: 'Ko Jums reikia?', dCertificate: 'Pažymos iš darbo', dBank: 'Pakeisti banko sąskaitą', dPhone: 'Pakeisti telefono numerį', dAddress: 'Pakeisti adresą',
  dNow: (v) => `Dabar: ${v}`, dNoneYet: 'Dabar: dar nenurodyta', dPurpose: 'Kam ji reikalinga? (nebūtina)', dNew: 'Nauja',
  dBankHint: 'Jūsų IBAN, pvz. LT12 3456 …', dSavedWhen: 'Išsaugoma, kai patvirtina vadovas.', dSend: 'Siųsti',
  myAll: 'Mano prašymai', noneYet: 'Prašymų dar nėra.',
  lHoliday: (paid) => (paid ? 'Atostogos' : 'Nemokamos laisvos dienos'), lSwap: (name) => `Pasikeitimas su ${name}`, lSwapFrom: (name) => `${name} siūlė apsikeisti`,
  lDays: 'Dienos, kai negaliu dirbti', lData: (k) => ({ certificate: 'Pažyma iš darbo', bank_account: 'Nauja banko sąskaita', phone: 'Naujas telefono numeris', address: 'Naujas adresas' } as Record<string, string>)[k] ?? k,
  sAsked: (name) => `laukiama: ${name}`, sDeclined: (name) => `${name} nesutiko`, sChecking: 'tikrinamos taisyklės',
  sBroken: 'negalima', sWaiting: 'laukiama vadovo atsakymo', sApproved: 'patvirtinta', sRefused: 'vadovas nesutiko',
  wantsExtraNote: 'kitomis dienomis norite papildomų pamainų', certificateReady: 'pažyma yra skiltyje „Dokumentai“',
  certTitle: 'Pažymos iš darbo',
  reqErrors: {
    'swap:worker': 'Keistis gali tik darbuotojas.', 'swap:mine': 'Pasirinkite vieną savo būsimų pamainų.', 'swap:theirs': 'Pasirinkite vieną kolegos būsimų pamainų.',
    'swap:past': 'Viena iš pamainų jau praėjo.', 'swap:open': 'Dėl vienos iš šių pamainų jau laukiama atsakymo.',
    'days:worker': 'Tai gali siųsti tik darbuotojas.', 'days:order': 'Pasirinkite pirmą ir paskutinę dieną.', 'days:past': 'Pirma diena jau praėjo.',
    'days:long': 'Vienu kartu siųskite ne daugiau kaip du mėnesius.', 'days:overlap': 'Dalį šių dienų jau siuntėte.',
    'data:worker': 'Tai gali siųsti tik darbuotojas.', 'data:kind': 'Pasirinkite, ko reikia.', 'data:phone': 'Įrašykite telefono numerį, pvz. +370 600 00000.',
    'data:iban': 'Tai neteisingas banko sąskaitos numeris (IBAN). Patikrinkite skaitmenis.', 'data:address': 'Įrašykite visą adresą (5–200 ženklų).',
    'data:open': 'To jau prašėte; pirmiausia sulaukite atsakymo.',
  },

  inboxEmpty: (sms, email) => `Pranešimų nėra. Kai pasikeis Jūsų pamainos, tai matysite čia${sms ? ' ir gausite SMS' : email ? ' ir gausite el. laišką' : ''}.`,
  markAll: 'Pažymėti visus kaip perskaitytus',
  answerBy: (when) => `Atsakykite iki ${when}`,
  aAcknowledge: 'Susipažinau', aSeeWeek: 'Žiūrėti savo savaitę', aUpload: 'Įkelti naują', aOk: 'Gerai',
  did: (action, when) => ({ accepted: `Sutikote ${when}`, declined: `Atsisakėte ${when}`, acknowledged: `Susipažinote ${when}`,
    week: `Atidarėte savo savaitę ${when}`, upload: `Atidarėte įkėlimą ${when}`, ok: `Pažymėjote ${when}` } as Record<string, string>)[action] ?? when,
  offerGone: 'Šis pasiūlymas nebegalioja.', questionGone: 'Į šį klausimą jau atsakyta.',
  reachLink: 'Kaip su Jumis susisiekiame', reachTitle: 'Kaip su Jumis susisiekiame',
  reachSms: 'SMS žinutės', reachEmail: 'El. paštas („laukia pranešimas“)', reachOn: 'Įjungta', reachOff: 'Išjungta',
  reachNight: 'Naktį (22:00–08:00) laukiame ryto, nebent reikalas skubus.',
  reachAlways: 'Visi pranešimai visada yra čia, skiltyje „Pranešimai“, kad ir ką pasirinktumėte.',
  reachSave: 'Išsaugoti', reachSaved: 'Išsaugota.',

  jobName: (job) => ({ cook: 'Virėjas (-a)', dishwasher: 'Indų plovėjas (-a)', bartender: 'Barmenas (-ė)', administrator: 'Administratorius (-ė)' } as Record<string, string>)[job] ?? 'Darbuotojas (-a)',
  jobLine: (job, station) => (station ? `${job} · darbo vieta „${station}“` : job),
  contractUpdated: 'Jūsų darbo sutartis atnaujinta',
  needTitle: 'Ko reikia darbui',
  itemName: (k) => ({ contract: 'Darbo sutartis', health: 'Sveikatos patikrinimas', hygiene: 'Higienos pažymėjimas', first_aid: 'Pirmosios pagalbos pažymėjimas', safety: 'Darbų saugos instruktažas', permit: 'Leidimas gyventi' } as Record<string, string>)[k] ?? k,
  stValid: (date) => (date ? `✔ Galioja iki ${date}` : '✔ Galioja'),
  stSoon: (n) => (n === 0 ? '⚠ Baigia galioti šiandien' : `⚠ Baigs galioti po ${n} d.`),
  stMissing: '✘ Trūksta', stExpired: (n) => `✘ Nebegalioja jau ${n} d.`,
  stDue: (n) => (n === 0 ? '⚠ Reikia šiandien' : `⚠ Reikia po ${n} d.`), stOverdue: (n) => `✘ Vėluoja ${n} d.`,
  missingPhoto: 'Trūksta. Nufotografuokite pažymėjimą ir įrašykite, iki kada jis galioja.',
  missingBy: (k) => ({ contract: 'Trūksta. Ją įkelia vadovas.', health: 'Trūksta. Vadovas įrašys po Jūsų sveikatos patikrinimo.',
    safety: 'Trūksta. Vadovas įrašys darbų saugos instruktažo datą.' } as Record<string, string>)[k] ?? 'Trūksta.',
  expiredPhoto: 'Nufotografuokite naują ir įrašykite, iki kada jis galioja.',
  doneNext: (done, next) => (done ? `Atlikta ${done} · kitas iki ${next}` : `Kitas iki ${next}`),
  e048: 'Gydytojas pildo elektroniniu būdu (forma E048) – įkelti nieko nereikia.',
  briefingBy: 'Instruktažą darbe veda vadovas – įkelti nieko nereikia.',
  remindOn: (date) => `Priminsime ${date}`,
  contractOnFile: 'Pasirašyta sutartis įkelta',
  recordsTitle: 'Mano įrašai', rOffers: 'Papildomos pamainos, kurias priėmiau', rSwaps: 'Pasikeitimai pamainomis', rLent: 'Valandos kituose restoranuose', rMonths: 'Valandos pagal mėnesius', rNone: 'Kol kas nieko.',
  rOffer: (day, time, pay) => `${day} · ${time} · ${pay}`,
  rSwap: (gave, took, name) => `Atidaviau ${gave} (${name}), perėmiau ${took}`,
  rLentLine: (day, where, h) => `${day} · ${where} · ${h}`,
  monthLine: (month, h, double) => `${month}: ${n1(h)} val.${double ? `, iš jų ${n1(double)} val. mokama dvigubai` : ''}`,
  printRecords: 'Spausdinti / išsaugoti PDF', printHint: 'Spausdinimo lange pasirinkite „Išsaugoti kaip PDF“.', recordsFor: (name, code, at) => `${name} (${code}) · parengta ${at}`,
  filesPrivate: 'Šiuos failus galite atidaryti tik Jūs ir Jūsų vadovai. Kiekvienas peržiūrėjimas užrašomas.',
  whoOpened: 'Kas atidarė Jūsų failus', noViews: 'Kol kas niekas.',

  guideTitle: 'Sveiki – trys dalykai, kuriuos verta žinoti', guideGotIt: 'Supratau', guideOf: (i) => `${i} iš 3`,
  guide: [
    { title: 'Viršuje – kita Jūsų pamaina', text: 'Po ja – Jūsų savaitė. Kitas savaites rodo rodyklės po savaite.' },
    { title: 'Pasiūlymai: sutikti arba atsisakyti, priežasties nereikia', text: 'Papildoma pamaina visada yra klausimas, ne nurodymas. Atsisakymas niekada nevertinamas prieš Jus.' },
    { title: 'Liga, atostogos, dokumentai?', text: 'Žalioje kortelėje spauskite „Sergu“. Atostogos ir išėjimas anksčiau – skiltyje „Prašymai“, sutartis – „Dokumentai“ (skirtukai apačioje).' },
  ],

  papersTitle: 'Mano dokumentai',
  contract: 'Mano darbo sutartis', contractNone: 'Sutarties čia dar nėra. Ją įkelia vadovas.',
  job: 'Pareigos', started: 'Dirbu nuo', hoursLine: 'Darbo laikas', type: 'Sutarties rūšis',
  notEntered: 'dar neįrašyta',
  hoursAverage: (pattern, avg) => [pattern, avg ? `vidutiniškai ${n1(avg)} val. per savaitę` : null].filter(Boolean).join(', ') || 'dar neįrašyta',
  permanent: 'neterminuota', fixedUntil: (day) => (day ? `terminuota, iki ${day}` : 'terminuota'),
  openContract: 'Atidaryti sutartį', addedOn: (day) => `įkelta ${day}`,
  pleaseRead: 'Nauja – prašome perskaityti', iveRead: 'Perskaičiau', readOn: (day) => `Perskaitėte ${day}.`,
  readSaved: 'Ačiū. Laikas išsaugotas.',
  olderContracts: 'Ankstesnės versijos',
  documents: 'Mano pažymėjimai',
  paper: (kind) => ({ hygiene: 'higienos pažymėjimas', health: 'sveikatos patikrinimas', permit: 'leidimas gyventi', first_aid: 'pirmosios pagalbos pažymėjimas', safety: 'darbų saugos instruktažas' } as Record<string, string>)[kind] ?? kind,
  paperExpiresIn: (what, days) => `Jūsų ${what} baigs galioti po ${days} d. – naują įkelkite čia`,
  paperExpiresToday: (what) => `Jūsų ${what} baigia galioti šiandien – naują įkelkite čia`,
  paperExpired: (what, days) => `Jūsų ${what} nebegalioja jau ${days} d. – naują įkelkite čia`,
  paperFine: (what, day) => `Jūsų ${what} galioja iki ${day}`,
  paperNoDate: (what) => `Jūsų ${what}: data dar neįrašyta – įkelkite nuotrauką ir paskutinę galiojimo dieną`,
  seePhoto: 'Žiūrėti failą', uploadNew: 'Įkelti naują',
  takePhoto: 'Nufotografuokite arba pasirinkite failą', validUntil: 'Galioja iki (paskutinė diena, parašyta dokumente)', sendPaper: 'Išsaugoti',
  paperSaved: 'Išsaugota. Vadovui pranešta – jis patikrins.',
  paperNeedsBoth: 'Pasirinkite nuotrauką ir paskutinę galiojimo dieną.',
  tooBig: 'Failas per didelis (ne daugiau kaip 8 MB). Nufotografuokite dar kartą mažesne kokybe.',
  papersPrivate: 'Šiuos dokumentus matote tik Jūs, Jūsų vadovas ir generalinis vadovas.',

  holidayTitle: 'Atostogos',
  daysLeft: (n, year) => `${year} m. Jums liko ${n1(n)} atostogų d.`,
  daysOf: (total, used, waiting) => `${n1(total)} d. per metus · panaudota ${n1(used)}${waiting ? ` · laukia atsakymo ${n1(waiting)}` : ''}`,
  askHoliday: 'Prašyti atostogų', firstDay: 'Pirma diena', lastDay: 'Paskutinė diena',
  thisUses: (x) => `Tam reikės ${x} Jūsų atostogų d. (skaičiuojamos tik Jūsų darbo dienos).`,
  usesNone: 'Tarp šių datų suplanuotų darbo dienų neturite. Jei tų dienų grafikas dar nesudarytas, paprašykite, kai jis bus.',
  afterThat: (n) => `Po to Jums liks ${n1(n)} d.`,
  notEnough: (x, left) => `Tam reikia ${x} d., o Jums liko tik ${n1(left)}.`,
  sendHoliday: 'Siųsti', holidaySent: 'Išsiųsta vadovui. Prašymas raštu parengtas už Jus. Atsakymą gausite skiltyje „Pranešimai“.',
  myRequests: 'Mano atostogų prašymai', noHolidayYet: 'Atostogų prašymų dar nėra.',
  hWaiting: 'laukiama atsakymo', hApproved: 'patvirtinta', hRefused: 'vadovas nesutiko',
  hReason: (why) => `Priežastis: ${why}`,
  writtenRequest: 'prašymas raštu',
  workingDays: (n) => `${n} darbo d.`,
  holidayErrors: {
    worker: 'Atostogų prašyti gali tik darbuotojas.', order: 'Pasirinkite pirmą ir paskutinę dieną.', past: 'Pirma diena jau praėjo.',
    long: 'Vienu kartu prašykite ne daugiau kaip dviejų mėnesių.', year: 'Kiekvieniems metams prašykite atskirai.',
    overlap: 'Dalies šių dienų jau prašėte.', none: 'Tarp šių datų suplanuotų darbo dienų neturite.',
  },
  lawHoliday: 'Darbo kodekso 126–128 str.',
};

export const TEXTS: Record<Lang, Texts> = { en, lt };
export const texts = (lang: string | null | undefined): Texts => TEXTS[isLang(lang) ? lang : 'en'];

// The server's error codes of request_holiday ("holiday:left:5:3") in the worker's own words.
export function holidayError(t: Texts, message: string): string {
  const [kind, code, a, b] = message.split(':');
  if (kind !== 'holiday') return t.reqErrors[`${kind}:${code}`] ?? message;
  if (code === 'left') return t.notEnough(Number(a), Number(b));
  return t.holidayErrors[code] ?? message;
}
// any request's error code ('swap:open', 'data:iban', 'holiday:left:5:3') in the worker's words
export const requestError = holidayError;
