// The manager's request cards in the Requests box of the Schedule page (holiday, leave early / come late, swap,
// days someone can't work, certificate or personal data), in English and Lithuanian side by side.
// The rule sentence inside a swap that no longer fits comes from the rules engine and stays English.
// NOTE: the Lithuanian was written by the developer's assistant and should be read once by a native speaker.
import type { Lang } from './worker-texts';
import type { DataKind } from './requests';
import type { Missing } from './leave';
import { ltCount } from './staff-texts';
import { whyTaker } from './rules/messages';

const s = (n: number) => (n === 1 ? '' : 's');
const hoursEn = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? '' : 's'}`;
const hoursLt = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1).replace('.', ',')} val.`;

const en = {
  approve: 'Approve', sayNo: 'Say no', reasonPh: 'Reason, if you say no (the worker reads it)', reasonAria: 'Reason, if you say no',
  // swap
  swap: (a: string, b: string, aDay: string, aTime: string, bDay: string, bTime: string) =>
    `${a} and ${b} want to swap: ${b} works ${aDay} (${aTime}), ${a} works ${bDay} (${bTime}). Both agree.`,
  swapBroken: (why: string) => `The schedule changed since; now the swap breaks a rule: ${why}`,
  swapOk: 'Checked again now: both weeks keep every work-time rule.',
  swapBlocked: 'Cannot be approved while it breaks a rule.',
  // days someone can't work
  cantWork: (name: string, span: string) => `${name} can’t work ${span}`,
  noReason: 'no reason given', extra: 'would like extra shifts on other days',
  plannedOn: (days: string) => `Already planned on ${days}. Approving does not remove these shifts: change them on the schedule.`,
  notPlanned: 'Not planned on these days. If you approve, nobody will offer them shifts on these days.',
  // certificate or personal data
  asks: (kind: DataKind) => ({ certificate: 'asks for a work certificate', phone: 'asks for a new phone number', bank_account: 'asks for a new bank account', address: 'asks for a new address' })[kind],
  forWhat: (note: string) => ` · for: “${note}”`,
  now: 'Now:', notGiven: 'not given', ibanOk: ' (the check digits of this IBAN are correct)',
  certHint: 'Approve makes the certificate (PDF, in Lithuanian) and puts it in the worker’s Documents.',
  approveCert: 'Approve and make it', approveChange: 'Confirm the change',
  // holiday
  holiday: (paid: boolean): string => (paid ? 'holiday' : 'unpaid days off'), asksFor: 'asks for',
  workingDays: (n: number) => `${n} working day${s(n)}`,
  paidLeft: (left: number, after: number) => ` · has ${left} day${s(left)} left this year (${after} after this)`,
  unpaidLeft: (left: number) => ` · without pay · the holiday days stay ${left}`,
  writtenPdf: 'the written request (PDF)',
  freeThatDay: (names: string) => `free that day and can cover: ${names}`, nobodyFree: 'nobody of this station is free that day',
  clash: (parts: string) => `Careful: ${parts}. If you approve, nobody of this station is left on those days.`,
  clashPart: (names: string, many: boolean, day: string) => `${names} (same station) ${many ? 'are' : 'is'} already on leave on ${day}`,
  and: ' and ',
  // leave early / come late
  leave: (name: string, early: boolean, at: string, day: string, choice: string) =>
    `${name} ${early ? `wants to leave at ${at}` : `can only start at ${at}`} on ${day}. They chose: ${choice}.`,
  choice: (missing: Missing, h: number) => ({ unpaid: `don’t pay the missing ${hoursEn(h)}`, holiday: `take the missing ${hoursEn(h)} from holiday days`, makeup: `work the missing ${hoursEn(h)} another day this month` })[missing],
  stale: 'The shift has changed since they asked, so the only answer left is no.',
  canTake: (first: string, rest: string, double: boolean) => `${first} can take ${rest} (${double ? 'their rest day, so double pay' : 'planned in time, so normal pay'}).`,
  nobodyTakes: (rest: string) => `Nobody is free to take ${rest}.`,
  approveTaker: (first: string) => `Approve — ${first} takes over`, approveNobody: 'Approve — nobody takes over',
  shortOk: 'Somebody else is at this station for those hours', shortNo: 'Nobody else is at this station for those hours, so someone has to take over',
  commentPh: 'Short comment for a no', commentAria: (name: string) => `Comment for ${name}`,
  why: (first: string) => `Why ${first}?`,
  whyTaker: (tier: 1 | 2 | 3, reserve: boolean, station: string, start: string, end: string) => whyTaker({ tier, reserve }, station, start, end),
  others: 'Others:', change: 'change', nobodyElse: 'Nobody else is free for those hours.',
  pay: (double: boolean): string => (double ? 'double pay' : 'normal pay'), reserveWord: 'reserve, ',
};
export type RequestCardTexts = typeof en;

const lt: RequestCardTexts = {
  approve: 'Patvirtinti', sayNo: 'Atsakyti ne', reasonPh: 'Priežastis, jei atsakote ne (darbuotojas ją perskaitys)', reasonAria: 'Priežastis, jei atsakote ne',
  swap: (a, b, aDay, aTime, bDay, bTime) => `${a} ir ${b} nori apsikeisti: ${b} dirba ${aDay} (${aTime}), ${a} dirba ${bDay} (${bTime}). Abu sutinka.`,
  swapBroken: (why) => `Nuo tada grafikas pasikeitė; dabar pasikeitimas pažeidžia taisyklę: ${why}`,
  swapOk: 'Patikrinta dar kartą: abiejų savaitės atitinka visas darbo laiko taisykles.',
  swapBlocked: 'Negalima patvirtinti, kol pažeidžiama taisyklė.',
  cantWork: (name, span) => `${name} negali dirbti ${span}`,
  noReason: 'priežastis nenurodyta', extra: 'norėtų papildomų pamainų kitomis dienomis',
  plannedOn: (days) => `Jau suplanuota: ${days}. Patvirtinus šios pamainos nepašalinamos – pakeiskite jas grafike.`,
  notPlanned: 'Šiomis dienomis nesuplanuota. Patvirtinus, šiomis dienomis niekas nesiūlys pamainų.',
  asks: (kind) => ({ certificate: 'prašo darbo pažymos', phone: 'prašo pakeisti telefono numerį', bank_account: 'prašo pakeisti banko sąskaitą', address: 'prašo pakeisti adresą' })[kind],
  forWhat: (note) => ` · kam: „${note}“`,
  now: 'Dabar:', notGiven: 'nenurodyta', ibanOk: ' (šio IBAN kontroliniai skaitmenys teisingi)',
  certHint: 'Patvirtinus sudaroma pažyma (PDF, lietuvių kalba) ir įdedama į darbuotojo dokumentus.',
  approveCert: 'Patvirtinti ir sudaryti', approveChange: 'Patvirtinti pakeitimą',
  holiday: (paid) => (paid ? 'atostogų' : 'nemokamų laisvų dienų'), asksFor: 'prašo',
  workingDays: (n) => `${n} ${ltCount(n, 'darbo diena', 'darbo dienos', 'darbo dienų')}`,
  paidLeft: (left, after) => ` · šiais metais liko ${left} d. (po šių – ${after})`,
  unpaidLeft: (left) => ` · be užmokesčio · atostogų dienų lieka ${left}`,
  writtenPdf: 'rašytinis prašymas (PDF)',
  freeThatDay: (names) => `tą dieną laisvi ir gali pavaduoti: ${names}`, nobodyFree: 'tą dieną iš šios darbo vietos niekas nelaisvas',
  clash: (parts) => `Atsargiai: ${parts}. Patvirtinus, tomis dienomis iš šios darbo vietos nieko neliks.`,
  clashPart: (names, _many, day) => `${names} (ta pati darbo vieta) jau atostogauja ${day}`,
  and: ' ir ',
  leave: (name, early, at, day, choice) => `${name} ${early ? `nori išeiti ${at}` : `gali pradėti tik ${at}`} (${day}). Pasirinko: ${choice}.`,
  choice: (missing, h) => ({ unpaid: `nemokėti už trūkstamas ${hoursLt(h)}`, holiday: `trūkstamas ${hoursLt(h)} paimti iš atostogų dienų`, makeup: `trūkstamas ${hoursLt(h)} atidirbti kitą šio mėnesio dieną` })[missing],
  stale: 'Nuo prašymo pamaina pasikeitė, todėl lieka tik atsakymas „ne“.',
  canTake: (first, rest, double) => `${first} gali perimti ${rest} (${double ? 'jo poilsio diena, todėl mokama dvigubai' : 'suplanuota laiku, todėl įprastas atlygis'}).`,
  nobodyTakes: (rest) => `Niekas nelaisvas perimti ${rest}.`,
  approveTaker: (first) => `Patvirtinti – perima ${first}`, approveNobody: 'Patvirtinti – niekas neperima',
  shortOk: 'Tomis valandomis šioje darbo vietoje yra kitas žmogus', shortNo: 'Tomis valandomis šioje darbo vietoje nieko kito nėra, todėl kažkas turi perimti',
  commentPh: 'Trumpas komentaras, jei atsakote ne', commentAria: (name) => `Komentaras: ${name}`,
  why: (first) => `Kodėl ${first}?`,
  whyTaker: (tier, reserve, station, start, end) => {
    const when = start >= '16:00' ? 'tą vakarą laisvas' : end <= '13:00' ? 'tą rytą laisvas' : 'tuo metu laisvas';
    const fit = tier === 1 ? `Taip pat dirba darbo vietoje „${station}“` : reserve ? `Rezervas, apmokytas darbo vietai „${station}“` : `Apmokytas darbo vietai „${station}“`;
    return `${fit}, ${when} ir neviršija įstatymo valandų.`;
  },
  others: 'Kiti:', change: 'keisti', nobodyElse: 'Tomis valandomis daugiau niekas nelaisvas.',
  pay: (double) => (double ? 'mokama dvigubai' : 'įprastas atlygis'), reserveWord: 'rezervas, ',
};

export const REQUEST_CARD_TEXTS: Record<Lang, RequestCardTexts> = { en, lt };
export const requestCardTexts = (lang: string | null | undefined): RequestCardTexts => REQUEST_CARD_TEXTS[lang === 'lt' ? 'lt' : 'en'];
