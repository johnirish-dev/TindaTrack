import { describe, expect, test } from '@jest/globals';

import { reversalOf } from '../undo';
import { assertCanUndo, assertCanWithdraw, heldFor, oldestUnpaidAt, owedBy, splitPayment, unpaidByCharge, unpaidOnDay, type UtangEntry, type UtangType } from '../utang';

let next = 0;
function entry(type: UtangType, amountCentavos: number): UtangEntry {
  next += 1;
  return { id: `e${next}`, at: next, type, amountCentavos };
}

describe('utang', () => {
  test('balance and oldest unpaid, paying oldest first', () => {
    const history = [entry('charge', 5000), entry('charge', 3000), entry('payment', 6000)];
    expect(owedBy(history)).toBe(2000);
    expect(oldestUnpaidAt(history)).toBe(history[1].at);
  });

  test('left money never pays utang by itself', () => {
    const history = [entry('charge', 8000), entry('deposit', 10000)];
    expect(owedBy(history)).toBe(8000);
    expect(heldFor(history)).toBe(10000);
    expect(oldestUnpaidAt(history)).toBe(history[0].at);
  });

  test('they can take part or all of it', () => {
    const left = [entry('deposit', 10000)];
    const part = [...left, entry('withdrawal', 4000)];
    expect(heldFor(part)).toBe(6000);
    expect(heldFor([...part, entry('withdrawal', 6000)])).toBe(0);
    expect(() => assertCanWithdraw(part, 7000)).toThrow();
    expect(() => assertCanWithdraw(part, -500)).toThrow();
  });

  test('using left money for utang is a choice recorded as two entries', () => {
    const history = [entry('charge', 8000), entry('deposit', 10000), entry('withdrawal', 8000), entry('payment', 8000)];
    expect(owedBy(history)).toBe(0);
    expect(heldFor(history)).toBe(2000);
  });

  test('overpaying splits into payment and left money', () => {
    expect(splitPayment([entry('charge', 8000)], 10000)).toEqual({ paymentCentavos: 8000, depositCentavos: 2000 });
    expect(splitPayment([], 500)).toEqual({ paymentCentavos: 0, depositCentavos: 500 });
  });

  test('an undone entry does not count', () => {
    const history = [entry('charge', 5000)];
    const undo = reversalOf(history, history[0].id, 'u1', 99, 'mali');
    expect(owedBy([...history, undo])).toBe(0);
  });

  test('blocks undoing money already taken, or utang already paid', () => {
    const left = [entry('deposit', 10000), entry('withdrawal', 4000)];
    expect(() => assertCanUndo(left, left[0].id)).toThrow();
    expect(() => assertCanUndo(left, left[1].id)).not.toThrow();
    const paid = [entry('charge', 5000), entry('payment', 5000)];
    expect(() => assertCanUndo(paid, paid[0].id)).toThrow();
  });

  test('undoing a payment makes the utang unpaid again', () => {
    const history = [entry('charge', 5000), entry('payment', 5000)];
    const undo = reversalOf(history, history[1].id, 'u2', 99, 'mali');
    expect(oldestUnpaidAt([...history, undo])).toBe(history[0].at);
  });
});

describe('paying the utang of one day', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const base = Date.UTC(2026, 11, 7, 2);
  let n = 0;
  const on = (day: number, type: UtangType, amountCentavos: number, forDay?: string): UtangEntry => {
    n += 1;
    return { id: `d${n}`, at: base + day * DAY + n, type, amountCentavos, forDay };
  };

  test('a payment for a day covers that day, not the oldest', () => {
    const old = on(0, 'charge', 5000);
    const newer = on(2, 'charge', 3000);
    const entries = [old, newer, on(3, 'payment', 3000, '2026-12-09')];
    expect(unpaidByCharge(entries).get(newer.id)).toBe(0);
    expect(unpaidByCharge(entries).get(old.id)).toBe(5000);
    expect(oldestUnpaidAt(entries)).toBe(old.at);
    expect(unpaidOnDay(entries, '2026-12-09')).toBe(0);
    expect(unpaidOnDay(entries, '2026-12-07')).toBe(5000);
  });

  test('a payment with no day covers the oldest first', () => {
    const old = on(0, 'charge', 5000);
    const newer = on(2, 'charge', 3000);
    const left = unpaidByCharge([old, newer, on(3, 'payment', 6000)]);
    expect([left.get(old.id), left.get(newer.id)]).toEqual([0, 2000]);
  });

  test('what a day payment cannot use goes to the oldest', () => {
    const old = on(0, 'charge', 5000);
    const newer = on(2, 'charge', 3000);
    const undone = on(2, 'charge', 1000);
    const pay = on(3, 'payment', 4000, '2026-12-09');
    // The 1000 charge of that day was undone later, so the payment is 1000 too big for the day.
    const entries = [old, newer, undone, pay, reversalOf([old, newer, undone], undone.id, 'r1', base + 4 * DAY, 'mali')];
    const left = unpaidByCharge(entries);
    expect([left.get(old.id), left.get(newer.id)]).toEqual([4000, 0]);
    expect(owedBy(entries)).toBe(4000);
  });

  test('undoing a day payment makes the day unpaid again', () => {
    const charge = on(2, 'charge', 3000);
    const pay = on(3, 'payment', 3000, '2026-12-09');
    const entries = [charge, pay, reversalOf([charge, pay], pay.id, 'r2', base + 4 * DAY, 'mali')];
    expect(unpaidOnDay(entries, '2026-12-09')).toBe(3000);
  });
});
