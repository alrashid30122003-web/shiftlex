// The public home page, in Lithuanian (the default for a visitor) and English.
// NOTE: the Lithuanian was written by the developer's assistant and should be read once by a native speaker.
import type { Lang } from './worker-texts';
import { ltCount } from './staff-texts';

// The address shown in the footer. Empty: no contact line. (The student's own address is private: fill it in only
// when the student gives the address to show.)
export const CONTACT_EMAIL = '';

const en = {
  langLabel: 'Language', logIn: 'Log in', workspace: 'Open my workspace', home: 'Home', rules: 'The rules',
  title: 'Restaurant schedules checked against the Labour Code.',
  tagline: 'Broken rules shown before the week is sent. No phone calls when someone is sick. No paper at month end.',
  intro: 'One website for the whole team: managers plan on a computer, staff check shifts on their phone. Nothing to install: it opens in the browser.',
  tryDemo: 'Try the demo', tryHint: 'Opens the demonstration restaurant as Manager B. No password needed.',
  demoMissing: 'The demonstration is not set up on this site.',
  shotSchedule: 'The schedule of a demonstration restaurant: a red cell and the warning card say which Labour Code rule a shift breaks and what to do.',
  shotPhone: 'Eglė’s phone: a shift offer she can accept or decline.',
  steps: [
    ['Plan', 'Fill the week from each person’s work pattern and send it to workers 7 days ahead.'],
    ['Check', 'Every change is checked against the Labour Code before it is saved.'],
    ['Replace', 'When someone is sick, the shift is offered to the best colleague for whom it breaks no rule.'],
    ['Close the month', 'Hours, double pay and sick days go to your accountant in one file.'],
  ],
  facts: (rules: number) => [`${rules} Labour Code rules checked`, '1 minute to find a replacement', '0 paper forms'],
  roles: [
    ['Worker', 'own shifts, offers, sick report — on the website, from any phone'],
    ['Branch manager', 'the restaurant’s schedule, staff and replacements'],
    ['General manager', 'all restaurants, and anything that is still not solved'],
  ],
  // VERIFY: "stored in the EU" holds for this computer (Lithuania); check the region of the online database before
  // deploys resume.
  footerData: 'Data stored in the EU · nothing is deleted except a wrongly uploaded file, and every change to schedules and staff is logged',
  footerThesis: 'Bachelor’s thesis, Vilnius University Kaunas Faculty, 2026 · the checks follow the thesis’s reading of the Labour Code and are not legal advice · demo data is fictional, except the first names in branch A (used with permission)',
  contact: 'Contact:',
};
export type HomeTexts = typeof en;

const lt: HomeTexts = {
  langLabel: 'Kalba', logIn: 'Prisijungti', workspace: 'Atidaryti mano darbo vietą', home: 'Pradžia', rules: 'Taisyklės',
  title: 'Restoranų darbo grafikai, tikrinami pagal Darbo kodeksą.',
  tagline: 'Pažeistos taisyklės parodomos dar prieš išsiunčiant savaitę. Jokių skambučių, kai kas nors suserga. Jokių popierių mėnesio pabaigoje.',
  intro: 'Viena svetainė visai komandai: vadovai planuoja kompiuteryje, darbuotojai pamainas mato telefone. Nieko diegti nereikia – viskas veikia naršyklėje.',
  tryDemo: 'Išbandyti demonstraciją', tryHint: 'Atidaro demonstracinį restoraną kaip vadovas B. Slaptažodžio nereikia.',
  demoMissing: 'Šioje svetainėje demonstracija neįrengta.',
  shotSchedule: 'Demonstracinio restorano grafikas: raudonas langelis ir įspėjimo kortelė parodo, kurią Darbo kodekso taisyklę pamaina pažeidžia ir ką daryti.',
  shotPhone: 'Eglės telefonas: pasiūlyta pamaina, kurią ji gali priimti arba atsisakyti.',
  steps: [
    ['Planuokite', 'Užpildykite savaitę pagal kiekvieno žmogaus šabloną ir išsiųskite darbuotojams prieš 7 dienas.'],
    ['Tikrinkite', 'Kiekvienas pakeitimas prieš išsaugant patikrinamas pagal Darbo kodeksą.'],
    ['Pavaduokite', 'Kai kas nors suserga, pamaina pasiūloma tinkamiausiam kolegai, kuriam ji nepažeistų nė vienos taisyklės.'],
    ['Uždarykite mėnesį', 'Valandos, dvigubas apmokėjimas ir ligos dienos vienu failu keliauja buhalteriui.'],
  ],
  facts: (rules) => [`${rules} Darbo kodekso ${ltCount(rules, 'taisyklė tikrinama', 'taisyklės tikrinamos', 'taisyklių tikrinama')}`, '1 minutė pavaduojančiam rasti', '0 popierinių formų'],
  roles: [
    ['Darbuotojas', 'savo pamainos, pasiūlymai, pranešimas apie ligą – svetainėje, iš bet kurio telefono'],
    ['Padalinio vadovas', 'restorano grafikas, darbuotojai ir pavadavimai'],
    ['Generalinis vadovas', 'visi restoranai ir viskas, kas dar neišspręsta'],
  ],
  footerData: 'Duomenys saugomi ES · niekas netrinama, išskyrus per klaidą įkeltą failą, o kiekvienas grafikų ir darbuotojų pakeitimas užrašomas',
  footerThesis: 'Bakalauro baigiamasis darbas, Vilniaus universiteto Kauno fakultetas, 2026 · tikrinama pagal baigiamajame darbe pateiktą Darbo kodekso aiškinimą, tai nėra teisinė konsultacija · demonstraciniai duomenys išgalvoti, išskyrus padalinio A darbuotojų vardus (naudojami su sutikimu)',
  contact: 'Kontaktai:',
};

export const HOME_TEXTS: Record<Lang, HomeTexts> = { en, lt };
export const homeTexts = (lang: string | null | undefined): HomeTexts => HOME_TEXTS[lang === 'en' ? 'en' : 'lt'];
