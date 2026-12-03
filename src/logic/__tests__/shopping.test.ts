import { describe, expect, test } from '@jest/globals';

import { alreadyBought, listTotal, markBought, packsLeft, setItem, stillToBuy, suggestList } from '../shopping';

const noodles = { productId: 'noodles', stock: 4, avgPerDay: 4, lowStockQty: 0, packQty: 12, packCostCentavos: 15000 };
const sardines = { productId: 'sardines', stock: 6, avgPerDay: 2, lowStockQty: 0, packQty: 6, packCostCentavos: 12000 };

describe('budget suggestion', () => {
  test('buys for whatever runs out soonest until nothing fits', () => {
    const list = suggestList([noodles, sardines], 50000);
    expect(list.map((i) => [i.productId, i.packs])).toEqual([['noodles', 2], ['sardines', 1]]);
    expect(listTotal(list)).toBe(42000);
  });

  test('stops at 30 days even with a big budget', () => {
    const [item] = suggestList([noodles], 10_000_000);
    // 4 on hand + 10 boxes of 12 = 124, which is 31 days.
    expect(item.packs).toBe(10);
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

describe('editing and checking off the list', () => {
  const start = setItem([], { productId: 'noodles', packs: 2, packQty: 12, packCostCentavos: 15000 });

  test('buying less leaves the rest on the list', () => {
    const after = markBought(start, 'noodles', 12);
    expect(packsLeft(after[0])).toBe(1);
    expect(stillToBuy(after)).toHaveLength(1);
  });

  test('a finished item moves to bought, and can be undone', () => {
    const done = markBought(start, 'noodles', 24);
    expect(alreadyBought(done)).toHaveLength(1);
    expect(stillToBuy(markBought(done, 'noodles', -24))).toHaveLength(1);
  });

  test('other products leave the list alone; zero packs removes', () => {
    expect(markBought(start, 'sardines', 6)).toEqual(start);
    expect(setItem(start, { productId: 'noodles', packs: 0, packQty: 12, packCostCentavos: 15000 })).toEqual([]);
  });
});
