import { describe, expect, test } from '@jest/globals';

import { addToCart, cartTotal, priceCart, refreshCart, toSaleLines, type CartLine } from '../cart';
import { bestPrice, dealText, howText, priceTable, readDeals, splitTotal, type Deal, type Pool } from '../deals';

const CANDY: Deal[] = [
  [1, 200],
  [3, 500],
];
const pool: Pool = { id: 'g', name: 'Candy', deals: CANDY };
const piece = { label: 'piece', baseQty: 1, priceCentavos: 200, pool };
const take = (cart: CartLine[], id: string, times: number) => {
  for (let i = 0; i < times; i++) cart = addToCart(cart, id, id, piece);
  return cart;
};

describe('the cheapest price for a number of pieces', () => {
  test("the owner's candy: 3 for ₱5, otherwise ₱2 each", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => bestPrice(CANDY, n).total)).toEqual([200, 400, 500, 700, 900, 1000, 1200]);
    expect(howText(bestPrice(CANDY, 7).used)).toBe('2 × 3 for ₱5 + 1 × ₱2');
    expect(dealText(CANDY)).toBe('₱2 · 3 for ₱5');
  });

  test('picks the cheapest mix when there are two deals, not just the biggest first', () => {
    const deals: Deal[] = [
      [1, 500],
      [3, 1200],
      [5, 2400],
    ];
    expect(bestPrice(deals, 6).total).toBe(2400); // two of 3, not 5 + 1
  });

  test('a deal that saves nothing is still shown as the deal', () => {
    expect(howText(bestPrice([[1, 100], [3, 300]], 3).used)).toBe('1 × 3 for ₱3');
  });

  test('works for a large number, and needs a price for one', () => {
    expect(bestPrice(CANDY, 9999).total).toBe(3333 * 500);
    expect(() => bestPrice([[3, 500]], 3)).toThrow('1 piece');
  });

  test('saved text that is damaged is left out', () => {
    expect(readDeals('[[3,500],[1,200],["x",1],[2,-1]]')).toEqual([[1, 200], [3, 500]]);
    expect(readDeals('nope')).toEqual([]);
    expect(readDeals(null)).toEqual([]);
  });

  test('the price list for the product form', () => {
    expect(priceTable(CANDY).map((row) => row.total)).toEqual([200, 400, 500, 700, 900, 1000, 1200]);
    expect(priceTable([[3, 500]])).toEqual([]);
  });
});

describe('splitting a total', () => {
  test('always adds up exactly, with spare centavos in a fixed order', () => {
    expect(splitTotal(1200, [4, 3])).toEqual([686, 514]);
    expect(splitTotal(500, [1, 1, 1])).toEqual([167, 167, 166]);
    for (let total = 1; total < 300; total += 7) {
      const parts = splitTotal(total, [2, 5, 1, 9]);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
      expect(parts.every(Number.isInteger)).toBe(true);
    }
  });
});

describe('a sale with a price group', () => {
  test('different candies count together', () => {
    const cart = take(take([], 'mint', 2), 'fruit', 1);
    expect(cartTotal(cart)).toBe(500);
    const lines = toSaleLines(cart);
    expect(lines.map((l) => [l.baseQty, l.totalCentavos])).toEqual([[2, 333], [1, 167]]);
    expect(priceCart(cart).pools).toMatchObject([{ name: 'Candy', pieces: 3, total: 500 }]);
  });

  test('items without a group are priced as before', () => {
    let cart = take([], 'mint', 3);
    cart = addToCart(cart, 'egg', 'Egg', { label: 'piece', baseQty: 1, priceCentavos: 900 });
    cart = addToCart(cart, 'mint', 'mint', { label: 'pack', baseQty: 50, priceCentavos: 8000 });
    expect(cartTotal(cart)).toBe(500 + 900 + 8000);
  });

  test('a saved sale takes the prices and group of today, or none', () => {
    const cart = take([], 'mint', 3);
    const unit = { productId: 'mint', name: 'mint', baseUnit: 'piece' as const, ...piece };
    const dearer = { ...unit, pool: { ...pool, deals: [[1, 200], [3, 550]] as Deal[] } };
    expect(cartTotal(refreshCart(cart, [dearer]).cart)).toBe(550);
    const plain = { productId: 'mint', name: 'mint', baseUnit: 'piece' as const, label: 'piece', baseQty: 1, priceCentavos: 200 };
    expect(cartTotal(refreshCart(cart, [plain]).cart)).toBe(600);
  });
});
