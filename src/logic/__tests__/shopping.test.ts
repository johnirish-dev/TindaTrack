import { describe, expect, test } from '@jest/globals';

import { costOf, stillNeeded, suggestList } from '../shopping';

const noodles = { productId: 'noodles', stock: 4, avgPerDay: 4, lowStockQty: 0, packQty: 12, packCostCentavos: 15000, profitPerUnit: 200 };
const sardines = { productId: 'sardines', stock: 6, avgPerDay: 2, lowStockQty: 0, packQty: 6, packCostCentavos: 12000, profitPerUnit: 900 };

describe('budget suggestion', () => {
  test('the best earner per day comes first, one pack each in turn', () => {
    // Sardines earn 1,800 a day, noodles 800.
    const list = suggestList([noodles, sardines], 42000);
    expect(list.map((i) => [i.productId, i.packs])).toEqual([['sardines', 2], ['noodles', 1]]);
  });

  test('only what is out or has 3 days or less', () => {
    expect(suggestList([{ ...noodles, stock: 16 }], 50000)).toEqual([]);
    expect(suggestList([{ ...noodles, stock: 0 }], 15000)).toHaveLength(1);
  });

  test('stops at 30 days even with a big budget', () => {
    // 4 on hand + 10 boxes of 12 = 124, which is 31 days.
    expect(suggestList([noodles], 10_000_000)[0].packs).toBe(10);
  });

  test('a new item is bought only until above its low-stock number', () => {
    const fresh = { ...noodles, productId: 'new', stock: 1, avgPerDay: null, lowStockQty: 5, packQty: 3 };
    expect(suggestList([fresh], 10_000_000)[0].packs).toBe(2);
  });

  test('suggests nothing without money or sales', () => {
    expect(suggestList([noodles], 100)).toEqual([]);
    expect(suggestList([{ ...noodles, avgPerDay: 0 }], 50000)).toEqual([]);
  });
});

test('what is left is counted in pieces', () => {
  expect(stillNeeded({ packs: 2, packQty: 15, boughtQty: 10 })).toBe(20);
  expect(stillNeeded({ packs: 1, packQty: 15, boughtQty: 40 })).toBe(0);
  expect(costOf(20, 15, 15000)).toBe(20000);
});
