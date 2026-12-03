// Cases found in code review.
import { describe, expect, test } from '@jest/globals';

import { parsePeso } from '../money';
import { suggestedPrice } from '../pricing';
import { optionForAmount, optionForQuantity } from '../selling';
import { setItem, suggestList } from '../shopping';
import { costOf, inventoryOf, type Movement } from '../stock';
import { reversalOf } from '../undo';

const kilo = { label: '1 kilo', baseQty: 1000, priceCentavos: 5500 };
const quarter = { label: '1/4', baseQty: 250, priceCentavos: 1500 };

describe('typed money', () => {
  test('a comma is only a thousands separator', () => {
    expect(parsePeso('12,50')).toBeNull();
    expect(parsePeso('12 50')).toBeNull();
    expect(parsePeso('₱ 1,234.50')).toBe(123450);
    expect(parsePeso('99999999999999999')).toBeNull();
  });
});

describe('stock without a known cost', () => {
  test('takes the cost of the next restock', () => {
    const history: Movement[] = [
      { id: 'a', at: 1, type: 'count', qty: 10 },
      { id: 'b', at: 2, type: 'restock', qty: 12, paidCentavos: 15000 },
    ];
    const inventory = inventoryOf(history);
    expect(costOf(inventory, 1)).toBe(1250);
    expect(inventory.valueCentavos).toBe(27500);
  });

  test('an empty database field is not a cost of zero', () => {
    const history = [
      { id: 'a', at: 1, type: 'restock', qty: 10, paidCentavos: 10000 },
      { id: 'b', at: 2, type: 'count', qty: 2, paidCentavos: null },
    ] as unknown as Movement[];
    expect(inventoryOf(history).valueCentavos).toBe(12000);
  });
});

describe('selling', () => {
  test('a bigger weight never costs less than a smaller priced size', () => {
    expect(optionForQuantity([quarter], kilo, 260).priceCentavos).toBe(1500);
  });

  test('less money than a priced size gets less than its weight', () => {
    expect(optionForAmount([quarter], kilo, 1400).baseQty).toBe(249);
  });

  test('rounds the exact amount once', () => {
    // 270 g at 49.99 a kilo is 13.4973 pesos.
    expect(optionForQuantity([], { ...kilo, priceCentavos: 4999 }, 270).priceCentavos).toBe(1300);
  });

  test('never sells nothing for money, or suggests a free price', () => {
    expect(() => optionForAmount([], kilo, 1)).toThrow();
    expect(suggestedPrice(4000, 100, 1, 10)).toBe(100);
  });
});

describe('shopping list input', () => {
  const noodles = { productId: 'n', stock: 0, avgPerDay: 4, lowStockQty: 0, packQty: 12, packCostCentavos: 15000 };

  test('one pack size per product', () => {
    expect(() => suggestList([noodles, { ...noodles, packQty: 1 }], 20000)).toThrow();
  });

  test('a pack must hold something', () => {
    expect(() => setItem([], { productId: 'n', packs: 1, packQty: 0, packCostCentavos: 1 })).toThrow();
  });
});

test('undoing a count does not repeat what was counted', () => {
  const count = { id: 'c', at: 1, qty: -3, countedQty: 7 };
  expect(reversalOf([count], 'c', 'u', 2, 'mali')).not.toHaveProperty('countedQty');
});

test('undo cancels every amount and does not copy private or sync fields', () => {
  const line = { id: 'l', at: 1, count: 2, baseQty: 24, totalCentavos: 3000, costCentavos: 2500, note: 'x', createdAt: 1 };
  const undo = reversalOf([line], 'l', 'u', 2, 'mali');
  expect(undo).toEqual({ id: 'u', at: 2, count: -2, baseQty: -24, totalCentavos: -3000, costCentavos: -2500, reversesId: 'l', reason: 'mali' });
});
