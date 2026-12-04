import { describe, expect, test } from '@jest/globals';

import { addToCart, cartTotal, readCart, refreshCart, setCount, toSaleLines } from '../cart';

const piece = { label: 'piece', baseQty: 1, priceCentavos: 1500 };
const box = { label: 'box', baseQty: 12, priceCentavos: 17000 };

describe('cart', () => {
  const cart = addToCart(addToCart(addToCart([], 'n', 'Noodles', piece), 'n', 'Noodles', piece), 'n', 'Noodles', box);

  test('adds up lines, totals and stock to take', () => {
    expect(cart.map((line) => line.count)).toEqual([2, 1]);
    expect(cartTotal(cart)).toBe(20000);
    expect(toSaleLines(cart).map((line) => [line.baseQty, line.totalCentavos])).toEqual([
      [2, 3000],
      [12, 17000],
    ]);
  });

  test('a count of zero removes the line', () => {
    expect(setCount(cart, cart[0].key, 0)).toHaveLength(1);
    expect(setCount(cart, cart[0].key, 5)[0].count).toBe(5);
  });

  test('damaged saved text is ignored', () => {
    expect(readCart(JSON.stringify([...cart, { ...cart[0], count: -1 }]))).toEqual(cart);
    expect(readCart('not json')).toEqual([]);
    expect(readCart(undefined)).toEqual([]);
  });

  test('a saved sale takes today’s prices and reports what can no longer be sold', () => {
    const rice = (label: string, baseQty: number, priceCentavos: number) =>
      ({ productId: 'r', name: 'Rice', baseUnit: 'gram' as const, label, baseQty, priceCentavos });
    let saved = addToCart([], 'r', 'Rice', rice('1 kilo', 1000, 5000));
    saved = addToCart(saved, 'r', 'Rice', { label: '0.75 kilo', baseQty: 750, priceCentavos: 3800 }, 'kilos');
    saved = addToCart(saved, 'r', 'Rice', { label: '₱20.00', baseQty: 400, priceCentavos: 2000 }, 'pesos');
    saved = addToCart(saved, 'gone', 'Soap', piece);

    const fresh = refreshCart(saved, [rice('1 kilo', 1000, 6000)]);
    expect(fresh.removed).toEqual(['Soap']);
    expect(fresh.cart.map((line) => [line.label, line.unitQty, line.priceCentavos])).toEqual([
      ['1 kilo', 1000, 6000],
      ['0.75 kilo', 750, 4500],
      ['₱20.00', 333, 2000],
    ]);
  });
});
