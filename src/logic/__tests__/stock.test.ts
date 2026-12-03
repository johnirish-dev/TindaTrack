import { describe, expect, test } from '@jest/globals';

import { costOf, countDifference, inventoryOf, stockOnHand, type Movement, type MovementType } from '../stock';
import { reversalOf } from '../undo';

let next = 0;
function move(type: MovementType, qty: number, paidCentavos?: number): Movement {
  next += 1;
  return { id: `m${next}`, at: next, type, qty, paidCentavos };
}

describe('stock ledger', () => {
  test('stock is the sum of all changes', () => {
    const history = [move('restock', 12, 15000), move('sale', -2), move('household', -1), move('spoilage', -1)];
    expect(stockOnHand(history)).toBe(8);
    expect(countDifference(history, 7)).toBe(-1);
  });

  test('undo keeps both entries and needs a reason', () => {
    const history = [move('restock', 12, 15000), move('sale', -2)];
    const undo = reversalOf(history, history[1].id, 'u1', 99, 'mali ang scan');
    expect(stockOnHand([...history, undo])).toBe(12);
    expect(undo.qty).toBe(2);
    expect([...history, undo].reduce((sum, m) => sum + m.qty, 0)).toBe(12);
    expect(() => reversalOf(history, history[1].id, 'u2', 99, ' ')).toThrow();
    expect(() => reversalOf([...history, undo], history[1].id, 'u3', 99, 'ulit')).toThrow();
  });
});

describe('cost of stock', () => {
  test('1 box for ₱150 is ₱12.50 each', () => {
    expect(costOf(inventoryOf([move('restock', 12, 15000)]), 1)).toBe(1250);
  });

  test('blends old and new cost', () => {
    const inventory = inventoryOf([move('restock', 10, 10000), move('sale', -5), move('restock', 5, 7000)]);
    expect(inventory).toMatchObject({ qty: 10, valueCentavos: 12000 });
  });

  test('stays exact for goods counted in grams', () => {
    const inventory = inventoryOf([move('restock', 1000, 10500)]);
    expect(costOf(inventory, 1000)).toBe(10500);
    expect(costOf(inventory, 240)).toBe(2520);
  });

  test('after selling past zero, the new cost applies', () => {
    const history = [move('restock', 2, 2000), move('sale', -3)];
    expect(inventoryOf(history)).toMatchObject({ qty: -1, valueCentavos: 0 });
    expect(costOf(inventoryOf(history), 1)).toBe(1000);
    const restocked = inventoryOf([...history, move('restock', 11, 22000)]);
    expect(restocked).toMatchObject({ qty: 10, valueCentavos: 20000 });
  });

  test('undoing an old restock recalculates the cost', () => {
    const history = [move('restock', 10, 10000), move('restock', 10, 20000), move('sale', -5)];
    const undo = reversalOf(history, history[1].id, 'u4', 999, 'doble');
    expect(inventoryOf([...history, undo])).toMatchObject({ qty: 5, valueCentavos: 5000 });
  });

  test('opening stock with a cost does not drag the average to zero', () => {
    const inventory = inventoryOf([move('count', 10, 12500), move('restock', 12, 15000)]);
    expect(costOf(inventory, 1)).toBe(1250);
  });

  test('changes at the same time follow the order they were saved', () => {
    const history: Movement[] = [
      { id: 'c', at: 2, seq: 3, type: 'restock', qty: 10, paidCentavos: 20000 },
      { id: 'b', at: 2, seq: 2, type: 'sale', qty: -10 },
      { id: 'a', at: 1, seq: 1, type: 'restock', qty: 10, paidCentavos: 10000 },
    ];
    expect(inventoryOf(history).valueCentavos).toBe(20000);
  });

  test('a count that finds more keeps the same unit cost', () => {
    const inventory = inventoryOf([move('restock', 10, 10000), move('count', 2)]);
    expect(inventory).toMatchObject({ qty: 12, valueCentavos: 12000 });
  });
});
