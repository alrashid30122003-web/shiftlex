// The manager's page of one worker's papers (Staff → a person → Papers → Open the papers page), in English and
// Lithuanian side by side. The names of jobs and papers come from the worker texts (src/lib/worker-texts.ts).
// NOTE: the Lithuanian was written by the developer's assistant and should be read once by a native speaker.
import type { Lang } from './worker-texts';

const en = {
  back: '← Staff', title: (name: string) => `Papers of ${name}`, noStation: 'no station yet',
  holidayLeft: (n: number | null) => `${n ?? '?'} holiday days left this year`, onlyWorker: 'The worker sees all of this on “My papers”; nobody else does.',
  workerNotFound: 'Worker not found.',
  contract: 'Contract', job: 'Job', started: 'First day of work', kind: 'Kind of contract', permanent: 'permanent', fixed: 'fixed-term',
  lastDay: 'Last day (fixed-term only)', leaveDays: 'Holiday days a year', save: 'Save',
  leaveHint: 'Holiday days: 20 working days is the usual number for a five-day week; check the', leaveHint2: 'for your work pattern and for parents.',
  addChanged: 'Add a changed contract (PDF or photo)', addSigned: 'Add the signed contract (PDF or photo)', add: 'Add',
  contractFile: 'contract', added: (when: string) => `added ${when}`, current: 'current',
  readBy: (when: string) => `read by the worker ${when}`, notRead: 'not read yet', noContract: 'No contract file yet.',
  remove: 'Remove', removeSure: (what: string) => `Remove ${what} for good? The file is deleted and cannot be brought back.`, removeYes: 'Yes, remove it',
  removeContract: (name: string) => `the contract file “${name}”`,
  checksTitle: 'Health check and safety briefing',
  checksHint: 'The worker sees these on her Documents page and gets an Inbox message 60 and 30 days before “next by”. Left empty, “next by” is one year after the day it was done (VERIFY the interval for your kind of work).',
  health: 'Health check (form E048)', safety: 'Safety briefing',
  doneNext: (done: string | null, next: string, days: number) => `${done ? `done ${done} · ` : ''}next by ${next}${days < 0 ? ` · ${-days} days late` : ` · ${days} days`}`,
  missing: 'missing', doneOn: 'Done on', givenOn: 'Given on', nextBy: 'Next by (optional)',
  datedTitle: 'Papers with a last day (photos)',
  datedHint: 'The worker gets an Inbox message 60 and 30 days before a paper runs out, and can add a photo of the new one herself. You can also type the date here, with or without a file. Added the wrong one? “Remove” takes it away; the one before it counts again.',
  ranOut: (days: number) => `ran out ${days} days ago`, validUntil: (date: string, days: number) => `valid until ${date} · ${days} days`, noDate: 'no date yet',
  openFile: (byWorker: boolean) => `open the file${byWorker ? ' (added by the worker)' : ''}`,
  removeFileAndDate: (paper: string) => `this ${paper} file and its date`, removeDate: (paper: string) => `this date of the ${paper}`,
  until: 'Valid until', file: 'File (optional)',
  // messages after a button
  notRemoved: (why: string) => `Not removed: ${why}`, notSaved: (why: string) => `Not saved: ${why}`,
  checkSaved: (health: boolean, next: string) => `${health ? 'Health check' : 'Safety briefing'} saved. Next by ${next}.`,
  leaveRange: 'Not saved: holiday days a year must be a number between 0 and 60.',
  factsSaved: 'Saved. The worker sees these lines on “My papers”.', factsNoWorker: 'Not saved: worker not found.',
};
export type PapersManagerTexts = typeof en;

const lt: PapersManagerTexts = {
  back: '← Darbuotojai', title: (name) => `Dokumentai: ${name}`, noStation: 'dar be darbo vietos',
  holidayLeft: (n) => `šiais metais liko ${n ?? '?'} atostogų d.`, onlyWorker: 'Visa tai darbuotojas mato skiltyje „Mano dokumentai“; daugiau niekas.',
  workerNotFound: 'Darbuotojas nerastas.',
  contract: 'Darbo sutartis', job: 'Pareigos', started: 'Pirma darbo diena', kind: 'Sutarties rūšis', permanent: 'neterminuota', fixed: 'terminuota',
  lastDay: 'Paskutinė diena (tik terminuotai)', leaveDays: 'Atostogų dienų per metus', save: 'Išsaugoti',
  leaveHint: 'Atostogų dienos: penkių darbo dienų savaitei įprasta 20 darbo dienų; patikrinkite', leaveHint2: 'pagal darbo grafiką ir tėvams.',
  addChanged: 'Įkelti pakeistą sutartį (PDF arba nuotrauką)', addSigned: 'Įkelti pasirašytą sutartį (PDF arba nuotrauką)', add: 'Įkelti',
  contractFile: 'sutartis', added: (when) => `įkelta ${when}`, current: 'galiojanti',
  readBy: (when) => `darbuotojas perskaitė ${when}`, notRead: 'dar neperskaityta', noContract: 'Sutarties failo dar nėra.',
  remove: 'Pašalinti', removeSure: (what) => `Visam laikui pašalinti ${what}? Failas ištrinamas ir jo grąžinti nebus galima.`, removeYes: 'Taip, pašalinti',
  removeContract: (name) => `sutarties failą „${name}“`,
  checksTitle: 'Sveikatos patikrinimas ir darbų saugos instruktažas',
  checksHint: 'Darbuotojas tai mato savo dokumentų puslapyje ir likus 60 bei 30 dienų iki „kitas iki“ gauna pranešimą. Jei paliksite tuščią, „kitas iki“ bus po vienų metų nuo atlikimo dienos (PATIKRINKITE intervalą savo darbo pobūdžiui).',
  health: 'Sveikatos patikrinimas (forma E048)', safety: 'Darbų saugos instruktažas',
  doneNext: (done, next, days) => `${done ? `atlikta ${done} · ` : ''}kitas iki ${next}${days < 0 ? ` · vėluoja ${-days} d.` : ` · liko ${days} d.`}`,
  missing: 'trūksta', doneOn: 'Atlikta', givenOn: 'Vestas', nextBy: 'Kitas iki (neprivaloma)',
  datedTitle: 'Dokumentai su galiojimo pabaiga (nuotraukos)',
  datedHint: 'Likus 60 ir 30 dienų iki dokumento galiojimo pabaigos darbuotojas gauna pranešimą ir gali pats įkelti naujo nuotrauką. Datą galite įrašyti ir čia – su failu arba be jo. Įkėlėte ne tą? „Pašalinti“ jį pašalina, ir vėl galioja ankstesnis.',
  ranOut: (days) => `nebegalioja jau ${days} d.`, validUntil: (date, days) => `galioja iki ${date} · liko ${days} d.`, noDate: 'datos dar nėra',
  openFile: (byWorker) => `atidaryti failą${byWorker ? ' (įkėlė darbuotojas)' : ''}`,
  removeFileAndDate: (paper) => `šį failą (${paper}) ir jo datą`, removeDate: (paper) => `šią datą (${paper})`,
  until: 'Galioja iki', file: 'Failas (neprivaloma)',
  notRemoved: (why) => `Nepašalinta: ${why}`, notSaved: (why) => `Neišsaugota: ${why}`,
  checkSaved: (health, next) => `${health ? 'Sveikatos patikrinimas' : 'Darbų saugos instruktažas'} išsaugotas. Kitas iki ${next}.`,
  leaveRange: 'Neišsaugota: atostogų dienų per metus turi būti skaičius nuo 0 iki 60.',
  factsSaved: 'Išsaugota. Darbuotojas šias eilutes mato skiltyje „Mano dokumentai“.', factsNoWorker: 'Neišsaugota: darbuotojas nerastas.',
};

export const PAPERS_MANAGER_TEXTS: Record<Lang, PapersManagerTexts> = { en, lt };
export const papersManagerTexts = (lang: string | null | undefined): PapersManagerTexts => PAPERS_MANAGER_TEXTS[lang === 'lt' ? 'lt' : 'en'];
