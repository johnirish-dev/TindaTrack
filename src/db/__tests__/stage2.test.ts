/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { parseBackup } from '../backup';
import { MIGRATIONS } from '../schema';
import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

const NOON = Date.parse('2026-12-07T04:00:00Z');
let clock = NOON;
let id = 0;
let store: Store;
const options = { newId: () => `s${(id += 1)}`, now: () => (clock += 1) };

beforeEach(async () => {
  clock = NOON;
  store = await openStore(memoryDb(), options);
});

const add = (name: string, extra: object = {}) =>
  store.addProduct({
    name,
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 500 }],
    ...extra,
  });

const sell = (productId: string, qty: number, extra: object = {}) =>
  store.recordSale({
    payment: 'cash',
    userName: 'Owner',
    lines: [{ productId, label: 'piece', count: qty, baseQty: qty, totalCentavos: 500 * qty }],
    ...extra,
  });

const stock = async (productId: string) => (await store.listProducts()).find((p) => p.id === productId)!.stock;

describe('GCash, services and lending', () => {
  test('a GCash sale counts in sales and profit, and can be undone', async () => {
    const egg = await add('Egg', { opening: { qty: 10, paidCentavos: 3000 } });
    const saleId = await sell(egg, 2, { via: 'gcash' });
    expect(await store.dayReport()).toMatchObject({ gcashSalesCentavos: 1000, cashSalesCentavos: 0, profitCentavos: 400 });
    expect((await store.recentSales())[0].via).toBe('gcash');
    await store.voidSale(saleId, 'Wrong');
    expect((await store.dayReport()).gcashSalesCentavos).toBe(0);
  });

  test('only the fee of a service is counted, and undoing removes it', async () => {
    const serviceId = await store.recordService('cashin', 50000, 1000);
    await store.recordService('load', 5000, 300);
    expect(await store.dayReport()).toMatchObject({ feesCentavos: 1300, salesCentavos: 0, profitCentavos: 0 });
    await store.voidService(serviceId, 'Wrong');
    expect((await store.dayReport()).feesCentavos).toBe(300);
    await expect(store.voidService(serviceId, 'Again')).rejects.toThrow();
  });

  test('lent cash is owed and counted as utang given; GCash payment is marked', async () => {
    const ana = await store.addSuki('Sample Ana');
    await store.lendCash(ana, 10000);
    expect(await store.dayReport()).toMatchObject({ lentCentavos: 10000, utangGivenCentavos: 10000, salesCentavos: 0 });
    await store.payUtang(ana, 4000, 'gcash');
    const [paid, lent] = await store.sukiHistory(ana);
    expect(paid).toMatchObject({ type: 'payment', via: 'gcash' });
    expect(lent).toMatchObject({ type: 'charge', via: 'lent' });
    await store.undoUtang(paid.id, 'Wrong');
    await store.undoUtang(lent.id, 'Wrong');
    expect((await store.dayReport()).lentCentavos).toBe(0);
  });
});

describe('made and grown goods', () => {
  test('ice takes its cost from the water, and undo puts both back', async () => {
    const water = await add('Water', { opening: { qty: 10, paidCentavos: 20000 } });
    const ice = await add('Ice', { source: 'made' });
    await store.makeProduct({ productId: ice, fromId: water, usedQty: 2, madeQty: 50 });
    expect([await stock(water), await stock(ice)]).toEqual([8, 50]);
    await sell(ice, 10);
    // 10 pieces for 50.00, made from 40.00 of water: 80 centavos each.
    expect((await store.dayReport()).profitCentavos).toBe(5000 - 800);

    const batch = (await store.lastBatch(ice))!;
    expect(batch).toMatchObject({ qty: 50, usedQty: 2 });
    await store.undoBatch(batch.batchId, 'Wrong');
    expect([await stock(water), await stock(ice)]).toEqual([10, -10]);
    expect(await store.lastBatch(ice)).toBeUndefined();
  });

  test('what is grown is all profit and never suggested to buy', async () => {
    const kangkong = await add('Kangkong', { source: 'grown' });
    await store.addHarvest(kangkong, 5);
    await sell(kangkong, 5);
    expect(await store.dayReport()).toMatchObject({ profitCentavos: 2500, productsWithoutCost: 0 });
    expect((await store.listProducts())[0].hasCost).toBe(1);
    expect(await store.suggestShopping(100000)).toEqual({ items: 0, noCost: 0 });
  });
});

describe('older data', () => {
  test('a version 1 database is upgraded without losing rows', async () => {
    const db = memoryDb();
    await db.exec(MIGRATIONS[0]);
    await db.exec('PRAGMA user_version = 1');
    const common = "'x', 'st', 'd', 1, 1, 1, NULL";
    await db.run(`INSERT INTO sales (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, at, payment, totalCentavos, userName)
      VALUES (${common}, 1, 'cash', 700, 'Owner')`);
    const upgraded = await openStore(db, options);
    expect((await upgraded.recentSales())[0]).toMatchObject({ totalCentavos: 700, via: null });
    await upgraded.recordService('load', 1000, 100);
  });

  test('a backup made before the update still restores', async () => {
    await add('Egg');
    const backup = await store.exportData(false);
    const old = JSON.parse(JSON.stringify(backup));
    old.schemaVersion = 1;
    delete old.tables.services;
    for (const row of old.tables.products) {
      delete row.source;
      delete row.madeFrom;
    }
    await store.restore(parseBackup(JSON.stringify(old)));
    expect((await store.listProducts())[0]).toMatchObject({ name: 'Egg', source: null });
  });
});
