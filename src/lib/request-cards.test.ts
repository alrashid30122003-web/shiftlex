// The manager's request cards in LT / EN (25 Nov 2026): every text in both languages, the English words unchanged,
// and the Lithuanian number words.
import { describe, expect, it } from 'vitest';
import { REQUEST_CARD_TEXTS } from './request-card-texts';
import { whyTaker } from './rules/messages';

const { en, lt } = REQUEST_CARD_TEXTS;

describe('the manager’s request cards', () => {
  it('have every text in Lithuanian too', () => {
    expect(Object.keys(lt).sort()).toEqual(Object.keys(en).sort());
  });

  it('keep the English words the managers already know', () => {
    expect(en.leave('Lina', true, '17:00', '9 Nov', en.choice('unpaid', 5))).toBe('Lina wants to leave at 17:00 on 9 Nov. They chose: don’t pay the missing 5 hours.');
    expect(en.whyTaker(2, false, 'grill', '17:00', '22:00')).toBe(whyTaker({ tier: 2, reserve: false }, 'grill', '17:00', '22:00'));
    expect(en.approveTaker('Rita')).toBe('Approve — Rita takes over');
    expect(en.asks('bank_account')).toBe('asks for a new bank account');
  });

  it('say Lithuanian numbers the Lithuanian way', () => {
    expect([1, 3, 10, 21].map(lt.workingDays)).toEqual(['1 darbo diena', '3 darbo dienos', '10 darbo dienų', '21 darbo diena']);
    expect(lt.choice('makeup', 4.5)).toBe('trūkstamas 4,5 val. atidirbti kitą šio mėnesio dieną');
    expect(lt.sayNo).toBe('Atsakyti ne');
  });
});
