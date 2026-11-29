// How every rule is SAID to a restaurant manager, in plain words. One file, so the wording is easy to review.
// Each rule answers three questions:  what happened (title) · why it matters (law, in everyday words) · what to do (action).
// The rules engine (rules.ts) decides what is wrong and gives the numbers; nothing here changes what is allowed.
// The rule id and the article are kept for one small grey line under the text (and for the thesis).
import { dayLabel } from '../dates';
import { texts as workerTexts } from '../worker-texts';
import { ltCount } from '../staff-texts';
import { RULES, type RuleId, type Violation } from './rules';

export type RuleText = {
  title: string;    // what happened — no rule number, no article
  chip: string;     // the same in two or three words, for the small label next to a name
  law: string;      // why it matters: the law in one everyday sentence
  action: string;   // what to do now
  fix?: string;     // what to do on a warning card, when it differs from the general text on the Rules page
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
    law: 'Over the accounting period (here: one month) a worker may work at most 48 hours a week on average.',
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
    title: 'Two shifts at the same time',
    chip: 'Two shifts at once',
    law: 'A worker may not be put on two shifts in a row, let alone two at the same time. Shifts back to back without 11 hours of rest break the rest rule.',
    action: 'Give one of the two shifts to someone else.',
  },
  R9: {
    title: 'Too much overtime',
    chip: 'Overtime',
    // VERIFY: 8 / 12 / 180 hours (Art. 119)
    law: 'Overtime: at most 8 hours in any 7 days, 12 with the worker’s written agreement, and 180 hours a year.',
    action: 'Not checked yet: ShiftLex does not count overtime. Keep the count yourself until it does.',
  },
  R10: {
    title: 'This shift must be double pay',
    chip: 'Must be double pay',
    // VERIFY: that the worker must agree (work on a rest day not in the schedule)
    law: 'Work on a public holiday, or a shift added on a day off after the schedule was sent, is paid at least double. The worker must agree to it.',
    action: 'Nothing — the site marks it as double pay by itself, and the worker’s Accept is saved as their agreement.',
    fix: 'This shift was not marked double pay. Remove it and add it again: the site then marks it 2× by itself.',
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

// R12 on the Rules page: the whole rule in one text (a warning card shows one of the three situations above).
export const R12_SUMMARY: RuleText = {
  title: 'Send the schedule 7 days ahead', chip: 'Schedule notice',
  // VERIFY: 2 working days' notice for a change (Art. 115(2))
  law: 'Workers must see their schedule at least 7 days before it starts. A sent schedule may be changed only for a reason, with 2 working days’ notice.',
  action: 'Write the reason when you change a sent week. Very late changes are recorded in the log.',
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
    case 'R8': return `Already working at that time on ${d1}.`;
    case 'R9': return asIs(v);   // not checked by the engine yet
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

// The same "this case" sentence in Lithuanian (numbers with a decimal comma, days as "Tr 28").
function hereLt(v: Violation, week?: number): string {
  const m = v.message, day = (iso?: string) => (iso ? workerTexts('lt').dayShort(iso) : ''), d0 = day(v.days[0]), d1 = day(v.days[1]);
  const num = (x: string) => x.replace('.', ',');
  let n: string | undefined;
  switch (textKey(v)) {
    case 'R1': return (n = first(/^([\d.]+) h shift/, m)) ? `${d0} pamaina trunka ${num(n)} darbo val. Riba – 12.` : asIs(v);
    case 'R2': return (n = first(/^([\d.]+) h planned/, m)) ? `Nuo ${d0} iki ${d1} suplanuota ${num(n)} val. Riba – 52.` : asIs(v);
    case 'R3': return (n = first(/^([\d.]+) h in 7 days/, m)) ? `Nuo ${d0} iki ${d1} – ${num(n)} val. su papildomomis pamainomis. Riba – 60.` : asIs(v);
    case 'R4': return (n = first(/average ([\d.]+) h/, m)) ? `Vidutiniškai ${num(n)} val. per savaitę. Riba – 48.` : asIs(v);
    case 'R5': return (n = first(/^(\d+) working days/, m)) ? `Nuo ${d0} iki ${d1} – ${n} ${ltCount(Number(n), 'darbo diena', 'darbo dienos', 'darbo dienų')}. Riba – 6.` : asIs(v);
    case 'R6': return (n = first(/only ([\d.]+) h rest/, m)) ? `Tarp pamainų ${d0} ir ${d1} tik ${num(n)} val. poilsio. Reikia bent 11.` : asIs(v);
    case 'R7': return (n = first(/rest only ([\d.]+) h/, m)) ? `Ilgiausias poilsis nuo ${d0} iki ${d1} – ${num(n)} val. Reikia bent 35.` : asIs(v);
    case 'R8': return `Tuo metu jau dirba (${d1}).`;
    case 'R9': return asIs(v);
    case 'R10': return (n = first(/paid ([\d.]+)×/, m)) ? `${d0} pamaina pažymėta ${num(n)}× atlygiu${m.startsWith('public holiday') ? ', o tai valstybinė šventė' : ', o tai papildoma pamaina poilsio dieną'}.` : asIs(v);
    case 'R11': return (n = first(/^([\d.]+) night hour/, m)) ? `${num(n)} val. ${d0} pamainos – naktį.` : asIs(v);
    case 'R12-late': {
      const what = week ? `${week} savaitė` : 'Ši savaitė';
      if ((n = first(/announced (\d+) days? ahead/, m)) === undefined) return asIs(v);
      return n === '0' ? `${what} išsiųsta jos pradžios dieną arba vėliau – darbuotojai įspėti 0 dienų.` : `${what} išsiųsta tik likus ${n} d. iki pradžios.`;
    }
    case 'R12-reason': return 'Priežastis neįrašyta.';
    case 'R12-notice': return (n = first(/only (\d+) working day/, m)) ? (n === '0' ? `Iki ${d0} liko mažiau nei viena darbo diena.` : `Iki ${d0} liko tik ${n} darbo d.`) : asIs(v);
  }
}

// One problem, ready to show.
export type Explained = RuleText & { key: TextKey; rule: RuleId; level: Violation['level']; worker_id: string | null; here: string; ref: string };

export const ruleRef = (rule: RuleId) => `Rule ${rule} · Labour Code ${RULES[rule].article}`;

// lang 'lt': the card in Lithuanian (title, law, what to do, and this case)
export function explain(v: Violation, week?: number, lang: string = 'en'): Explained {
  const key = textKey(v);
  const text = lang === 'lt' ? (key in RULE_TEXT_LT ? RULE_TEXT_LT[key as keyof typeof RULE_TEXT_LT] : R12_CARDS_LT[key as keyof typeof R12_CARDS_LT]) : RULE_TEXT[key];
  return { ...text, key, rule: v.rule, level: v.level, worker_id: v.worker_id, here: lang === 'lt' ? hereLt(v, week) : here(v, week), ref: ruleRef(v.rule) };
}

// One sentence for the message after a button was refused: "Too many hours in 7 days. 60 hours planned … The limit is 52."
export const oneLine = (v: Violation, week?: number) => { const e = explain(v, week); return `${e.title}. ${e.here}`; };

// The rules page: every rule with its plain text, in English or Lithuanian (R12 shows the whole rule).
export const textOf = (rule: RuleId, lang: string = 'en'): RuleText =>
  lang === 'lt' ? (rule === 'R12' ? R12_SUMMARY_LT : RULE_TEXT_LT[rule]) : rule === 'R12' ? R12_SUMMARY : RULE_TEXT[rule];

// "Art. 115(3)" as written in Lithuanian: "DK 115 str. 3 d."; "Art. 114(1), 119(3)" → "DK 114 str. 1 d., 119 str. 3 d."
export const ltArticle = (article: string) =>
  'DK ' + article.replace(/^Art\.\s*/, '').split(/,\s*/).map((a) => { const m = a.match(/^(\d+)(?:\(([^)]+)\))?$/); return m ? `${m[1]} str.${m[2] ? ` ${m[2]} d.` : ''}` : a; }).join(', ');

// The same texts in Lithuanian (the Rules page). NOTE: written by the developer's assistant; to be read by a native speaker.
export const RULE_TEXT_LT: Record<Exclude<RuleId, 'R12'>, RuleText> = {
  R1: { title: 'Pamaina per ilga', chip: 'Per ilga pamaina', law: 'Viena pamaina gali trukti ne daugiau kaip 12 darbo valandų. Nemokamos pertraukos neskaičiuojamos.', action: 'Sutrumpinkite pamainą arba padalykite ją dviem žmonėms.' },
  R2: { title: 'Per daug valandų per 7 dienas', chip: 'Per daug valandų', law: 'Darbuotojui galima suplanuoti ne daugiau kaip 52 valandas per bet kurias 7 dienas iš eilės – ne tik nuo pirmadienio iki sekmadienio.', action: 'Spustelėkite raudoną pamainą ir perduokite ją kitam, sutrumpinkite arba pašalinkite.' },
  R3: { title: 'Per daug valandų per 7 dienas, net su papildomomis pamainomis', chip: 'Per daug valandų', law: 'Su papildomomis pamainomis ir viršvalandžiais niekas negali dirbti daugiau kaip 60 valandų per bet kurias 7 dienas iš eilės.', action: 'Perduokite vieną raudonų pamainų kitam. Šis žmogus dabar negali imti dar vienos papildomos pamainos.' },
  R4: { title: 'Per daug valandų vidutiniškai per mėnesį', chip: 'Per pilnas mėnuo', law: 'Per apskaitinį laikotarpį (čia – vieną mėnesį) darbuotojas vidutiniškai gali dirbti ne daugiau kaip 48 valandas per savaitę.', action: 'Ateinančiomis savaitėmis suplanuokite šiam žmogui mažiau valandų arba pasidalykite jo pamainas su kolega.' },
  R5: { title: 'Per 7 dienas nėra poilsio dienos', chip: 'Nėra poilsio dienos', law: 'Darbuotojas gali dirbti ne daugiau kaip 6 dienas per bet kurias 7 dienas iš eilės. Kiekvienam reikia poilsio dienos.', action: 'Atlaisvinkite vieną raudonų dienų: spustelėkite pamainą ir perduokite ją kitam.' },
  R6: { title: 'Per trumpas poilsis tarp pamainų', chip: 'Per trumpas poilsis', law: 'Tarp vienos pamainos pabaigos ir kitos pradžios darbuotojas turi ilsėtis ne mažiau kaip 11 valandų.', action: 'Antrą pamainą pradėkite vėliau, pirmą baikite anksčiau arba vieną jų perduokite kitam.' },
  R7: { title: 'Per 7 dienas nėra ilgo poilsio', chip: 'Nėra ilgo poilsio', law: 'Per bet kurias 7 dienas darbuotojas turi turėti vieną nepertraukiamą ne trumpesnį kaip 35 valandų poilsį – maždaug pusantros laisvos dienos.', action: 'Atlaisvinkite dvi gretimas dienas arba vieną laisvą dieną ir vėlesnę pradžią po jos.' },
  R8: { title: 'Dvi pamainos tuo pačiu metu', chip: 'Dvi pamainos kartu', law: 'Draudžiama skirti darbuotoją dirbti dvi pamainas iš eilės, juo labiau – dvi pamainas tuo pačiu metu. Pamainos viena po kitos be 11 valandų poilsio pažeidžia poilsio tarp pamainų taisyklę.', action: 'Vieną iš dviejų pamainų perduokite kitam.' },
  R9: { title: 'Per daug viršvalandžių', chip: 'Viršvalandžiai', law: 'Viršvalandžiai: ne daugiau kaip 8 valandos per bet kurias 7 dienas, 12 – su rašytiniu darbuotojo sutikimu, ir 180 valandų per metus.', action: 'Dar netikrinama: ShiftLex viršvalandžių neskaičiuoja. Kol kas skaičiuokite patys.' },
  R10: { title: 'Ši pamaina turi būti apmokama dvigubai', chip: 'Turi būti 2×', law: 'Darbas švenčių dieną arba pamaina, pridėta poilsio dieną jau išsiuntus grafiką, apmokama ne mažiau kaip dvigubai. Darbuotojas turi sutikti.', action: 'Nieko – svetainė pati pažymi dvigubą apmokėjimą, o darbuotojo „Sutinku“ išsaugomas kaip jo sutikimas.',
    fix: 'Ši pamaina nepažymėta dvigubu atlygiu. Pašalinkite ją ir pridėkite iš naujo – svetainė pati pažymės 2×.' },
  R11: { title: 'Dalis pamainos – naktinis darbas', chip: 'Naktinis darbas', law: 'Valandos nuo 22:00 iki 06:00 yra naktinis darbas. Jos apmokamos ne mažiau kaip pusantro karto.', action: 'Grafiko keisti nereikia. Naktinės valandos mėnesio pabaigoje išvardijamos atskirai, kad būtų apmokėtos.' },
};
// the three R12 warning cards in Lithuanian
export const R12_CARDS_LT: Record<'R12-late' | 'R12-reason' | 'R12-notice', RuleText> = {
  'R12-late': { title: 'Grafikas darbuotojams išsiųstas per vėlai', chip: 'Išsiųsta per vėlai', law: 'Darbuotojai turi matyti savo grafiką ne vėliau kaip prieš 7 dienas iki jo pradžios.',
    action: 'Atšaukti nieko nereikia – grafikas jau išsiųstas. Kitą kartą išsiųskite iki ankstesnio pirmadienio. Pavėluotas paskelbimas užrašomas žurnale.' },
  'R12-reason': { title: 'Šiai savaitei keisti reikia priežasties', chip: 'Reikia priežasties', law: 'Ši savaitė jau išsiųsta darbuotojams. Po to keisti galima tik nurodžius rašytinę priežastį.',
    action: 'Įrašykite priežastį laukelyje „Priežastis“ (pvz., „Laima paprašė papildomos pamainos“) ir paspauskite mygtuką dar kartą.' },
  'R12-notice': { title: 'Pakeitimas – per trumpu įspėjimu', chip: 'Trumpas įspėjimas', law: 'Apie pakeitimą darbuotojai turi būti informuoti ne vėliau kaip prieš 2 darbo dienas. Vėliau – tik darbuotojui sutikus.',
    action: 'Pirmiausia paklauskite darbuotojo. Jei sutinka, išsaugokite pakeitimą. Įrašyta priežastis lieka kaip įrašas.' },
};
export const R12_SUMMARY_LT: RuleText = {
  title: 'Grafikas siunčiamas prieš 7 dienas', chip: 'Grafiko paskelbimas',
  law: 'Darbuotojai turi matyti savo grafiką ne vėliau kaip prieš 7 dienas iki jo pradžios. Išsiųstą grafiką galima keisti tik dėl priežasties, įspėjus prieš 2 darbo dienas.',
  action: 'Keisdami išsiųstą savaitę, įrašykite priežastį. Labai vėlyvi pakeitimai užrašomi žurnale.',
};

// "Why Lukas?" under a leave-early request: why this person is suggested for the remaining hours. Plain words only;
// the checks behind it are in cover.ts (who may be asked) and rules.ts (R1–R8 on every 7-day window, Art. 114, 115, 122).
export function whyTaker(c: { tier: 1 | 2 | 3; reserve: boolean }, station: string, start: string, end: string) {
  const when = start >= '16:00' ? 'free that evening' : end <= '13:00' ? 'free that morning' : 'free at that time';
  const fit = c.tier === 1 ? `Works at the ${station} too` : c.reserve ? `A reserve trained for the ${station}` : `Trained for the ${station}`;
  return `${fit}, ${when}, and within the law’s hours.`;
}

