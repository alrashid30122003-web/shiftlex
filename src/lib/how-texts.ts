// The "How do I…?" page: one short card per situation, three numbered steps each, and a "Show me" button that opens
// the right page. English and Lithuanian side by side. The words on the buttons are the words the pages really show
// (e.g. “Mark sick (worker called in)”), so a reader can follow the steps on the screen. Printed, this page is the
// user guide appendix of the thesis.
// NOTE: the Lithuanian was written by the developer's assistant and should be read once by a native speaker.
import type { Lang } from './worker-texts';

export const MANAGER_CARDS = ['sick-tomorrow', 'leave-early', 'busy-day', 'new-person', 'someone-leaves', 'month-end', 'other-branch'] as const;
export const WORKER_CARDS = ['w-sick', 'w-holiday', 'w-swap', 'w-document'] as const;
export type CardId = (typeof MANAGER_CARDS)[number] | (typeof WORKER_CARDS)[number];

// Where "Show me" goes (the same in both languages). A manager's pages pick their own restaurant by themselves.
export const SHOW_ME: Record<CardId, string> = {
  'sick-tomorrow': '/schedule', 'leave-early': '/schedule?show=requests', 'busy-day': '/schedule', 'new-person': '/staff?add=1',
  'someone-leaves': '/staff', 'month-end': '/month', 'other-branch': '/schedule',
  'w-sick': '/me#sick', 'w-holiday': '/requests?form=holiday#form', 'w-swap': '/requests?form=swap#form', 'w-document': '/papers#documents',
};

// The card a "?" popup points to (src/components/Help.tsx); a topic not listed opens the top of the page.
export const CARD_FOR_TOPIC: Record<string, CardId> = {
  schedule: 'sick-tomorrow', replacement: 'sick-tomorrow', requests: 'leave-early', busyDay: 'busy-day', staff: 'new-person',
  monthEnd: 'month-end', branches: 'other-branch', attention: 'sick-tomorrow', deadlines: 'someone-leaves',
};

type Card = { title: string; steps: [string, string, string] };

const en = {
  title: 'How do I…?',
  intro: 'One card for each everyday situation: three steps, and a button that opens the right page.',
  managers: 'For managers', workers: 'For workers',
  workersNote: 'What your people do on their phone. They find the same cards under their name, at the top right.',
  showMe: 'Show me', print: 'Print / save as PDF', langLabel: 'Language of this page',
  printedTitle: 'ShiftLex — user guide: how do I…?', printedOn: (date: string) => `Printed ${date}`,
  cards: {
    'sick-tomorrow': { title: 'Someone is sick tomorrow', steps: [
      'On Schedule, click that person’s shift tomorrow and press “Mark sick (worker called in)”.',
      'The shift now says “Nobody yet”. Press “Find replacement”: ShiftLex lists who may take it, best choice first, and checks the law for each.',
      'Press “Offer to …”. The person answers on their phone; if they say no or do not answer in time, ShiftLex asks the next one by itself.'] },
    'leave-early': { title: 'A worker wants to leave early', steps: [
      'The worker asks in ShiftLex (Requests → “Leave early or come late”). On Schedule the chip “Requests: 1 waiting” turns blue.',
      'Open the request. It shows who could take over the rest of the day, and whether the station can do with one person less.',
      'Press “Approve — … takes over” or “Approve — nobody takes over”. The cell shows “leaves early 17:00” and the missing hours are counted at month end.'] },
    'busy-day': { title: 'A busy day is coming', steps: [
      'On Schedule press “+ Busy day” and choose the first and the last busy day.',
      'Say how many people each station needs (copy the last busy day if it was the same) and press “Save busy days”.',
      'The row “People planned” turns orange where too few are planned. Click a day off in someone’s row to add a shift there.'] },
    'new-person': { title: 'A new person starts', steps: [
      'Staff → “+ Add worker”: name, station, work pattern and place in the pattern (the partner takes the other one).',
      'The panel opens on the Login tab: type their e-mail, press “Invite (create login)” and give them the one-time password in person.',
      'Papers tab → “Open the papers page”: first day, contract file, and the dates of the health check and certificates.'] },
    'someone-leaves': { title: 'Someone leaves', steps: [
      'Staff → click the person → “Archive…” at the bottom of the panel.',
      'Choose the last working day and press “Yes, archive …”. Shifts after that day are removed; hours and papers are kept. Undo works right after.',
      'Tell Sodra the job has ended (2-SD) by the next working day, then press “Mark as sent” under “Show archived”.'] },
    'month-end': { title: 'It is the end of the month', steps: [
      'Open Month end. Each person’s hours are counted by kind: normal, double pay, night, lent, sick days, holiday.',
      'Check the list. From the last day of the month, press “Close …”: the timesheet (PDF) and the hours for payroll (Excel) are made; later changes are written down as corrections.',
      'If people were lent between restaurants, both managers confirm the hours act. Print it with “Print / save as PDF”.'] },
    'other-branch': { title: 'I need staff from another branch', steps: [
      'Open the shift with “Nobody yet” and press “Find replacement”. People of your other restaurants are listed too.',
      'Press “Ask Manager … to lend”. Their manager approves first, then the person answers on their phone. Until then the cell says “waiting for answer”.',
      'When they accept, the hours go on the month-end act between the two companies. Nothing else to do.'] },
    'w-sick': { title: 'I’m sick', steps: [
      'My week → “I’m sick”.',
      'Choose the days you are sick and send. You do not have to call anyone.',
      'Your manager finds a replacement. For sick pay, ask your doctor for a sick-leave certificate.'] },
    'w-holiday': { title: 'I want holiday', steps: [
      'Requests → “Holiday”. At the top you see how many days you have left this year.',
      'Choose the first and the last day and press “Ask for holiday”.',
      'Your manager answers. You get a message in Inbox, and the days show in your week.'] },
    'w-swap': { title: 'I want to swap a shift', steps: [
      'Requests → “Swap a shift”.',
      'Choose your shift, the colleague and their shift you would take instead. Before it is sent, ShiftLex checks the law for both of you.',
      'Your colleague says yes on their phone, then your manager approves. You both get a message.'] },
    'w-document': { title: 'My document runs out', steps: [
      'Documents → the line with ⚠ or ✘.',
      'Take a photo of the new certificate and enter the last day written on it. Press “Save”.',
      'Done: the line turns ✔. ShiftLex reminds you 60 and 30 days before it runs out again.'] },
  } as Record<CardId, Card>,
};
export type HowTexts = typeof en;

const lt: HowTexts = {
  title: 'Kaip man…?',
  intro: 'Viena kortelė kiekvienai kasdienei situacijai: trys žingsniai ir mygtukas, atidarantis reikiamą puslapį.',
  managers: 'Vadovams', workers: 'Darbuotojams',
  workersNote: 'Ką Jūsų darbuotojai daro telefone. Tas pačias korteles jie randa po savo vardu, viršuje dešinėje.',
  showMe: 'Parodyti', print: 'Spausdinti / išsaugoti PDF', langLabel: 'Šio puslapio kalba',
  printedTitle: 'ShiftLex – naudotojo vadovas: kaip man…?', printedOn: (date) => `Atspausdinta ${date}`,
  cards: {
    'sick-tomorrow': { title: 'Rytoj kažkas serga', steps: [
      'Grafike spustelėkite to žmogaus rytojaus pamainą ir paspauskite „Mark sick (worker called in)“.',
      'Pamainoje dabar parašyta „Dar niekas“. Paspauskite „Rasti pakaitinį“: ShiftLex parodo, kas gali ją perimti, geriausią pirmą, ir kiekvienam patikrina įstatymą.',
      'Paspauskite „Offer to …“. Žmogus atsako telefone; jei atsisako ar laiku neatsako, ShiftLex pats klausia kito.'] },
    'leave-early': { title: 'Darbuotojas nori išeiti anksčiau', steps: [
      'Darbuotojas paprašo ShiftLex (Prašymai → „Išeiti anksčiau arba ateiti vėliau“). Grafike mygtukas „Prašymai: 1 laukia“ tampa mėlynas.',
      'Atidarykite prašymą. Matysite, kas galėtų perimti likusią dienos dalį ir ar darbo vieta išsivers vienu žmogumi mažiau.',
      'Paspauskite „Approve — … takes over“ arba „Approve — nobody takes over“. Langelyje bus „išeina anksčiau 17:00“, o trūkstamos valandos įskaitomos mėnesio pabaigoje.'] },
    'busy-day': { title: 'Artėja įtempta diena', steps: [
      'Grafike paspauskite „+ Įtempta diena“ ir pasirinkite pirmą ir paskutinę įtemptą dieną.',
      'Nurodykite, kiek žmonių reikia kiekvienai darbo vietai (jei buvo taip pat – nukopijuokite paskutinę įtemptą dieną), ir paspauskite „Išsaugoti įtemptas dienas“.',
      'Eilutė „Suplanuota žmonių“ nusidažo oranžine ten, kur žmonių per mažai. Spustelėkite kieno nors poilsio dieną ir pridėkite pamainą.'] },
    'new-person': { title: 'Ateina naujas žmogus', steps: [
      'Darbuotojai → „+ Pridėti darbuotoją“: vardas, darbo vieta, šablonas ir vieta šablone (porininkas gauna kitą).',
      'Atsidaro skirtukas „Prisijungimas“: įrašykite el. paštą, paspauskite „Pakviesti (sukurti prisijungimą)“ ir asmeniškai perduokite vienkartinį slaptažodį.',
      'Skirtukas „Dokumentai“ → „Atidaryti dokumentų puslapį“: pirma darbo diena, sutarties failas, sveikatos patikrinimo ir pažymėjimų datos.'] },
    'someone-leaves': { title: 'Kažkas išeina', steps: [
      'Darbuotojai → spustelėkite žmogų → „Archyvuoti…“ skydelio apačioje.',
      'Pasirinkite paskutinę darbo dieną ir paspauskite „Taip, archyvuoti“. Vėlesnės pamainos pašalinamos, valandos ir dokumentai lieka. Iškart galima atšaukti.',
      'Kitą darbo dieną praneškite „Sodrai“ apie darbo pabaigą (2-SD) ir paspauskite „Pažymėti kaip išsiųstą“ skiltyje „Rodyti archyvuotus“.'] },
    'month-end': { title: 'Mėnesio pabaiga', steps: [
      'Atidarykite „Mėnesio pabaiga“. Kiekvieno žmogaus valandos suskaičiuotos pagal rūšį: įprastos, dvigubos, naktinės, paskolintos, ligos dienos, atostogos.',
      'Patikrinkite sąrašą. Nuo paskutinės mėnesio dienos paspauskite „Close …“: sudaromas žiniaraštis (PDF) ir valandos darbo užmokesčiui (Excel); vėlesni pakeitimai užrašomi kaip pataisymai.',
      'Jei žmonės buvo skolinami tarp restoranų, abu vadovai patvirtina valandų aktą. Atspausdinkite jį mygtuku „Print / save as PDF“.'] },
    'other-branch': { title: 'Reikia žmogaus iš kito padalinio', steps: [
      'Atidarykite pamainą su „Dar niekas“ ir paspauskite „Rasti pakaitinį“. Sąraše yra ir kitų Jūsų restoranų žmonės.',
      'Paspauskite „Ask Manager … to lend“. Pirmiausia sutinka jų vadovas, tada atsako pats žmogus. Iki tol langelyje parašyta „laukiama atsakymo“.',
      'Kai žmogus sutinka, valandos įrašomos į mėnesio pabaigos aktą tarp dviejų įmonių. Daugiau nieko daryti nereikia.'] },
    'w-sick': { title: 'Sergu', steps: [
      'Mano savaitė → „Sergu“.',
      'Pasirinkite dienas, kai sergate, ir išsiųskite. Niekam skambinti nereikia.',
      'Vadovas suras pakaitinį. Ligos išmokai gydytojo paprašykite nedarbingumo pažymėjimo.'] },
    'w-holiday': { title: 'Noriu atostogų', steps: [
      'Prašymai → „Atostogos“. Viršuje matysite, kiek dienų Jums liko šiais metais.',
      'Pasirinkite pirmą ir paskutinę dieną ir paspauskite „Prašyti atostogų“.',
      'Vadovas atsakys. Gausite pranešimą, o dienos atsiras Jūsų savaitėje.'] },
    'w-swap': { title: 'Noriu apsikeisti pamaina', steps: [
      'Prašymai → „Apsikeisti pamaina“.',
      'Pasirinkite savo pamainą, kolegą ir jo pamainą, kurią perimtumėte. Prieš išsiunčiant ShiftLex abiem patikrina įstatymo reikalavimus.',
      'Kolega sutinka telefone, tada patvirtina vadovas. Abu gausite pranešimą.'] },
    'w-document': { title: 'Baigia galioti mano dokumentas', steps: [
      'Dokumentai → eilutė su ⚠ arba ✘.',
      'Nufotografuokite naują pažymėjimą ir įrašykite paskutinę jame nurodytą dieną. Paspauskite „Išsaugoti“.',
      'Atlikta: eilutė tampa ✔. ShiftLex primins likus 60 ir 30 dienų iki kitos pabaigos.'] },
  },
};

export const HOW_TEXTS: Record<Lang, HowTexts> = { en, lt };
export const howTexts = (lang: string | null | undefined): HowTexts => HOW_TEXTS[lang === 'lt' ? 'lt' : 'en'];
