/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { manilaDay } from '../../logic/time';
import { ONE_OFF, openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

const DAY = 24 * 60 * 60 * 1000;
// Noon in Manila.
const NOON = Date.parse('2026-12-07T04:00:00Z');

let store: Store;
let id = 0;
let clock = NOON;

beforeEach(async () => {
  clock = NOON;
  store = await openStore(memoryDb(), { newId: () => `t${(id += 1)}`, now: () => (clock += 1) });
});

const base = { category: 'Food', baseUnit: 'piece' as const, lowStockQty: 0 };

const add = (name: string, extra: object = {}) =>
  store.addProduct({ ...base, name, units: [{ label: 'piece', baseQty: 1, priceCentavos: 1500 }], ...extra });

const sell = (productId: string, qty: number, extra: object = {}) =>
  store.recordSale({
    payment: 'cash',
    userName: 'Owner',
    lines: [{ productId, label: 'piece', count: qty, baseQty: qty, totalCentavos: 1500 * qty }],
    ...extra,
  });

async function setCost(productId: string, paidCentavos: number) {
  const units = (await store.getProduct(productId)).units.map((u) => ({
    id: u.id,
    label: u.label,
    baseQty: u.baseQty,
    priceCentavos: u.priceCentavos!,
  }));
  await store.updateProduct(productId, { ...base, name: 'Soap', units, cost: { paidCentavos, forQty: 1 } });
}

describe('cost typed without stock', () => {
  test('is kept, used for profit, and does not replace a known cost', async () => {
    const productId = await add('Soap', { cost: { paidCentavos: 12000, forQty: 12 } });
    expect((await store.listProducts())[0]).toMatchObject({ stock: 0, hasCost: 1 });
    await sell(productId, 2);
    expect((await store.dayReport()).profitCentavos).toBe(3000 - 2000);
    await setCost(productId, 1);
    expect((await store.getProduct(productId)).inventory.unitCentavos).not.toBe(1);
  });

  test('fills the gap later and values the stock already there', async () => {
    const productId = await add('Soap', { opening: { qty: 5 } });
    expect((await store.listProducts())[0].hasCost).toBe(0);
    await setCost(productId, 1000);
    expect((await store.getProduct(productId)).inventory).toMatchObject({ qty: 5, valueCentavos: 5000, costKnown: true });
  });
});

test('today counts only this Manila day, and leaves out undone and unknown-cost', async () => {
  const known = await add('Egg', { opening: { qty: 20, paidCentavos: 20000 } });
  const unknown = await add('Candy', { opening: { qty: 20 } });
  const suki = await store.addSuki('Demo Suki');
  await sell(known, 5, { at: NOON - DAY });
  await sell(known, 2);
  await sell(unknown, 1);
  await sell(known, 1, { payment: 'utang', sukiId: suki });
  await store.voidSale(await sell(known, 3), 'Wrong');
  await store.addOldUtang(suki, 9900);
  await store.payUtang(suki, 1000);

  expect(await store.dayReport()).toEqual({
    salesCount: 3,
    salesCentavos: 6000,
    cashSalesCentavos: expect.any(Number),
    gcashSalesCentavos: 0,
    feesCentavos: 0,
    lentCentavos: 0,
    utangGivenCentavos: 1500,
    utangPaidCentavos: 1000,
    profitCentavos: 4500 - 3000,
    productsWithoutCost: 1,
    top: [
      { name: 'Egg', total: 4500 },
      { name: 'Candy', total: 1500 },
    ],
  });
});

describe('shopping list', () => {
  const tray = (productId: string) => ({ productId, label: 'tray', count: 1, packQty: 30, packCostCentavos: 25000 });

  test('suggests within the budget, checks off on restock, and undoes', async () => {
    const productId = await add('Egg', { lowStockQty: 5, opening: { qty: 2, paidCentavos: 2000 } });
    await add('Mystery');
    expect(await store.suggestShopping(5000)).toEqual({ items: 1, noCost: 1 });
    expect((await store.listShopping())[0]).toMatchObject({ name: 'Egg', packQty: 1, packCostCentavos: 1000, estimated: 1 });

    const restockId = await store.recordRestock({ place: 'x', lines: [tray(productId)] });
    expect((await store.listShopping())[0].boughtQty).toBe(30);
    await store.voidRestock(restockId, 'Wrong');
    expect((await store.listShopping())[0].boughtQty).toBe(0);
  });

  test('undoing an older restock leaves a newer list alone', async () => {
    const productId = await add('Egg', { opening: { qty: 2, paidCentavos: 2000 } });
    const restockId = await store.recordRestock({ place: 'x', lines: [tray(productId)] });
    await sell(productId, 32);
    await store.suggestShopping(100000);
    await store.voidRestock(restockId, 'Wrong');
    const [item] = await store.listShopping();
    expect(item.boughtQty).toBe(0);
    await store.setShoppingPacks(item.id, 0);
    expect(await store.listShopping()).toEqual([]);
  });

  test('a size changed once keeps the usual pack, and the rest stays listed', async () => {
    const productId = await add('Egg', { lowStockQty: 5 });
    await store.recordRestock({ place: 'x', lines: [tray(productId)] });
    await sell(productId, 30);
    await store.suggestShopping(25000);
    await store.recordRestock({
      place: 'x',
      lines: [{ productId, label: ONE_OFF, count: 1, packQty: 10, packCostCentavos: 9000 }],
    });
    const [egg] = await store.outlook();
    expect(egg.usualQty).toBe(30);
    expect(egg.pack).toMatchObject({ packQty: 30, packCostCentavos: 27000 });

    await store.suggestShopping(25000);
    expect((await store.listShopping())[0]).toMatchObject({ packs: 1, packQty: 30, boughtQty: 10 });
  });

  test('the report covers a stretch of days', async () => {
    const productId = await add('Soap', { cost: { paidCentavos: 1000, forQty: 1 } });
    await sell(productId, 2, { at: NOON - DAY });
    await sell(productId, 1);
    const week = await store.rangeReport(7);
    expect(week).toMatchObject({ salesCentavos: 4500, profitCentavos: 1500 });
    expect(week.points.slice(-2).map((p) => p.sales)).toEqual([3000, 1500]);
    expect((await store.rangeReport(1)).salesCentavos).toBe(1500);
  });
});

describe('reports for other periods', () => {
  test('a month, a year and one day add up the same sales', async () => {
    const productId = await add('Soap', { cost: { paidCentavos: 1000, forQty: 1 } });
    await sell(productId, 2, { at: NOON - 40 * DAY });
    await sell(productId, 1);
    const month = manilaDay(NOON).slice(0, 7).split('-').map(Number);
    const here = await store.periodReport({ kind: 'month', year: month[0], month: month[1] });
    expect(here.points.at(-1)!.sales).toBe(1500);
    const whole = await store.periodReport({ kind: 'year', year: month[0] });
    expect(whole.points.reduce((sum, p) => sum + p.sales, 0)).toBe(whole.salesCentavos);
    const one = await store.periodReport({ kind: 'day', day: manilaDay(NOON - 40 * DAY) });
    expect(one).toMatchObject({ salesCentavos: 3000, profitCentavos: 1000 });
    expect(one.points.reduce((sum, p) => sum + p.sales, 0)).toBe(3000);
    expect((await store.periodReport({ kind: 'last', days: 7 })).points.at(-1)!.profit).toBe(500);
  });
});
