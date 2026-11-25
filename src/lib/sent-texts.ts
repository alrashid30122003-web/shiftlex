// The manager's "Sent messages" page, the manager's Inbox, and the two demo buttons (fill Eglė's Inbox, reset the
// demo), in English and Lithuanian side by side. The manager picks LT / EN on Schedule or Staff (saved with the login).
// NOTE: the Lithuanian was written by the developer's assistant and should be read once by a native speaker.
import type { Lang } from './worker-texts';

const en = {
  // Sent messages
  sentTitle: 'Sent messages',
  sentIntro: (gm: boolean) => `Every e-mail and text message (SMS) to ${gm ? 'the people of all your restaurants' : 'the people of your restaurant'}, newest first. Text messages are in test mode: they are written down here but not really sent. An e-mail only says that a message is waiting in ShiftLex, never the message itself. At night (22:00–08:00) messages wait until morning, unless they are urgent.`,
  colTime: 'Time', colTo: 'Worker', colBranch: 'Restaurant', colChannel: 'Channel', colText: 'Text', colStatus: 'Status',
  sms: 'SMS', email: 'E-mail',
  stTest: 'test mode — not really sent', stSent: (when: string) => `sent ${when}`, stWaitUntil: (time: string) => `waiting until ${time}`,
  stFailed: (why: string) => `not sent: ${why}`, stRetry: (why: string) => `will try again: ${why}`, stQueued: 'waiting to be sent',
  noneSent: 'No e-mails or text messages yet.',
  // demo: fill Eglė's Inbox
  fillText: 'Demo: give Eglė (B-002) five example messages — an offer, next week sent, a holiday approved, a certificate running out, a Saturday changed.',
  fillButton: 'Fill Eglė’s Inbox with 5 example messages',
  filled: (lines: string[]) => `Eglė’s Inbox was filled. ${lines.join(' ')}`,
  notDone: (why: string) => `Not done: ${why}`,
  onlyDemo: 'Only in demo mode, for the demonstration restaurants.',
  noEgle: 'Eglė (B-002) or Jonas (B-001) is not in this group.',
  step: { offer: 'Offer', week: 'Week sent', holiday: 'Holiday', certificate: 'Certificate', saturday: 'Saturday' } as Record<string, string>,
  stepFailed: (name: string, why: string) => `${name}: not done (${why}).`,
  offerExists: 'Offer: Eglė already has one waiting.',
  offerDone: (day: string) => `Offer: Jonas is sick on ${day}; Eglė was offered the shift.`,
  offerNoDay: 'no day found on which Jonas works and Eglė may take his shift',
  weekDone: (monday: string) => `Week sent: the week of ${monday} was sent to the workers.`,
  holidayNoShifts: (monday: string) => `Eglė has no shifts in the week of ${monday}`,
  holidayDone: (from: string, to: string) => `Holiday: Eglė asked for ${from} – ${to}; approved.`,
  certDone: 'Certificate: Eglė’s hygiene certificate runs out in 30 days; the reminder was sent.',
  satNone: 'Eglė has no Saturday shift in a week that was sent',
  satRules: 'every new time would break a work-time rule',
  satDone: (day: string, start: string, end: string) => `Saturday: Eglė’s shift on ${day} is now ${start}–${end} (busy day).`,
  // demo: reset
  resetTitle: 'Reset demo',
  resetText: 'Wipes this database and builds the clean demo again: week 44, nobody sick yet, demo clock Wed 28 Oct 08:00. Everyone is logged out.',
  resetButton: 'Reset demo…', resetSure: 'Everything in this database is deleted and the demo is built again. This cannot be undone.', resetYes: 'Yes, wipe it and rebuild the demo',
  resetBlocked: 'Not in this database: it also holds your own work, and a reset would delete it.',
  blocker: { own_restaurant: 'a restaurant that signed up by itself', real_logins: 'logins with real e-mail addresses' } as Record<string, string>,
  resetOffline: 'Not on this site: its database cannot be rebuilt from the website.',
  resetFailed: (why: string) => `The demo was not reset: ${why}`,
  resetDone: 'The demo was built again. Log in with one of the demo accounts.',
  // the manager's Inbox
  inboxTitle: 'Inbox', markAll: 'Mark all read', isNew: 'new',
  inboxNone: 'No messages yet. News about your restaurant will show up here.',
  inboxSent: 'The e-mails and text messages sent to your people are listed on', inboxSentLink: 'Sent messages',
};
export type SentTexts = typeof en;

const lt: SentTexts = {
  sentTitle: 'Išsiųsti pranešimai',
  sentIntro: (gm) => `Visi el. laiškai ir SMS žinutės ${gm ? 'visų Jūsų restoranų žmonėms' : 'Jūsų restorano žmonėms'}, naujausi viršuje. SMS žinutės veikia bandomuoju režimu: jos užrašomos čia, bet iš tikrųjų nesiunčiamos. El. laiške tik pranešama, kad ShiftLex laukia žinutė, pati žinutė niekada nesiunčiama. Naktį (22:00–08:00) žinutės laukia ryto, nebent reikalas skubus.`,
  colTime: 'Laikas', colTo: 'Darbuotojas', colBranch: 'Restoranas', colChannel: 'Kanalas', colText: 'Tekstas', colStatus: 'Būsena',
  sms: 'SMS', email: 'El. paštas',
  stTest: 'bandomasis režimas – iš tikrųjų neišsiųsta', stSent: (when) => `išsiųsta ${when}`, stWaitUntil: (time) => `laukia iki ${time}`,
  stFailed: (why) => `neišsiųsta: ${why}`, stRetry: (why) => `bus bandoma dar kartą: ${why}`, stQueued: 'laukia išsiuntimo',
  noneSent: 'El. laiškų ir SMS žinučių dar nėra.',
  fillText: 'Demonstracija: Eglei (B-002) penki pavyzdiniai pranešimai – pasiūlymas, išsiųsta kita savaitė, patvirtintos atostogos, baigiantis galioti pažymėjimas, pakeistas šeštadienis.',
  fillButton: 'Įdėti 5 pavyzdinius pranešimus į Eglės pranešimų dėžutę',
  filled: (lines) => `Eglės pranešimų dėžutė užpildyta. ${lines.join(' ')}`,
  notDone: (why) => `Neatlikta: ${why}`,
  onlyDemo: 'Tik demonstraciniu režimu ir tik demonstraciniams restoranams.',
  noEgle: 'Šioje grupėje nėra Eglės (B-002) arba Jono (B-001).',
  step: { offer: 'Pasiūlymas', week: 'Išsiųsta savaitė', holiday: 'Atostogos', certificate: 'Pažymėjimas', saturday: 'Šeštadienis' },
  stepFailed: (name, why) => `${name}: neatlikta (${why}).`,
  offerExists: 'Pasiūlymas: Eglė jau turi laukiantį pasiūlymą.',
  offerDone: (day) => `Pasiūlymas: Jonas serga ${day}; Eglei pasiūlyta jo pamaina.`,
  offerNoDay: 'nerasta dienos, kai Jonas dirba ir Eglė galėtų perimti jo pamainą',
  weekDone: (monday) => `Išsiųsta savaitė: savaitė nuo ${monday} išsiųsta darbuotojams.`,
  holidayNoShifts: (monday) => `Eglė neturi pamainų savaitėje nuo ${monday}`,
  holidayDone: (from, to) => `Atostogos: Eglė paprašė ${from} – ${to}; patvirtinta.`,
  certDone: 'Pažymėjimas: Eglės higienos pažymėjimas baigs galioti po 30 dienų; priminimas išsiųstas.',
  satNone: 'Eglė neturi šeštadienio pamainos jau išsiųstoje savaitėje',
  satRules: 'bet koks naujas laikas pažeistų darbo laiko taisyklę',
  satDone: (day, start, end) => `Šeštadienis: Eglės pamaina ${day} dabar ${start}–${end} (įtempta diena).`,
  resetTitle: 'Atkurti demonstraciją',
  resetText: 'Ištrina šią duomenų bazę ir iš naujo sukuria švarią demonstraciją: 44 savaitė, dar niekas neserga, demonstracinis laikrodis – spalio 28 d., trečiadienis, 08:00. Visi atjungiami.',
  resetButton: 'Atkurti demonstraciją…', resetSure: 'Viskas šioje duomenų bazėje ištrinama ir demonstracija sukuriama iš naujo. Atšaukti nebus galima.', resetYes: 'Taip, ištrinti ir sukurti iš naujo',
  resetBlocked: 'Ne šioje duomenų bazėje: joje yra ir Jūsų pačių darbas, o atkūrimas jį ištrintų.',
  blocker: { own_restaurant: 'pačių užregistruotas restoranas', real_logins: 'prisijungimai su tikrais el. pašto adresais' },
  resetOffline: 'Ne šioje svetainėje: jos duomenų bazės negalima atkurti iš svetainės.',
  resetFailed: (why) => `Demonstracija neatkurta: ${why}`,
  resetDone: 'Demonstracija sukurta iš naujo. Prisijunkite viena iš demonstracinių paskyrų.',
  inboxTitle: 'Pranešimai', markAll: 'Pažymėti visus kaip perskaitytus', isNew: 'nauja',
  inboxNone: 'Pranešimų dar nėra. Čia matysite naujienas apie savo restoraną.',
  inboxSent: 'El. laiškai ir SMS žinutės Jūsų žmonėms išvardyti skiltyje', inboxSentLink: 'Išsiųsti pranešimai',
};

export const SENT_TEXTS: Record<Lang, SentTexts> = { en, lt };
export const sentTexts = (lang: string | null | undefined): SentTexts => SENT_TEXTS[lang === 'lt' ? 'lt' : 'en'];
