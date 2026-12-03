import { describe, expect, test } from '@jest/globals';

import { reversalOf } from '../undo';
import { assertCanWithdraw, balanceOf, heldFor, oldestUnpaidAt, owedBy, type UtangEntry, type UtangType } from '../utang';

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

  test('overpayment becomes credit and covers the next utang', () => {
    const history = [entry('charge', 8000), entry('payment', 10000)];
    expect(heldFor(history)).toBe(2000);
    expect(oldestUnpaidAt(history)).toBeNull();
    expect(owedBy([...history, entry('charge', 5000)])).toBe(3000);
  });

  test('left money can be claimed as cash, goods or both', () => {
    const left = [entry('deposit', 10000)];
    expect(() => assertCanWithdraw(left, 12000)).toThrow();
    const claimed = [...left, entry('withdrawal', 4000), entry('charge', 6000)];
    expect(balanceOf(claimed)).toBe(0);
  });

  test('an undone entry does not count', () => {
    const history = [entry('charge', 5000)];
    const undo = reversalOf(history, history[0].id, 'u1', 99, 'mali');
    expect(balanceOf([...history, undo])).toBe(0);
  });
});
