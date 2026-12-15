/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { addToCart, cartTotal, fromSale, refreshCart, toSaleLines } from '../../logic/cart';
import { optionForWay } from '../../logic/selling';
import { MIGRATIONS, SCHEMA_VERSION } from '../schema';
import { openStore, type NewProduct, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

let ids = 0;
let clock = 0;
const DAY = 24 * 60 * 60 * 1000;
const open = (db = memoryDb()) => openStore(db, { newId: () => `w${(ids += 1)}`, now: () => (clock += 1) });

let store: Store;
beforeEach(async () => {
  clock = 100 * DAY;
  store = await open();
});

const piece = { label: 'piece', baseQty: 1, priceCentavos: 800, quickButton: true };
const kilo = { label: 'kilo', baseQty: 1, priceCentavos: 18000, separate: true, costCentavos: 15000, anyAmount: true };
const hotdog: NewProduct = {
  name: 'Hotdog',
  category: 'Food',
  baseUnit: 'piece',
  lowStockQty: 0,
  tracking: 'check',
  units: [piece, kilo],
  cost: { paidCentavos: 500, forQty: 1 },
};
const coke: NewProduct = {
  name: 'Coke',
  category: 'Drinks',
  baseUnit: 'piece',
  lowStockQty: 2,
  units: [{ label: 'piece', baseQty: 1, priceCentavos: 2000 }],
  opening: { qty: 10, paidCentavos: 10000 },
};
const one = async (id: string) => (await store.listProducts()).find((p) => p.id === id)!;

describe('a product sold another way', () => {
  test('half a kilo has its own price and cost, and leaves the stock alone', async () => {
    const id = await store.addProduct(hotdog);
    const units = await store.listSellUnits();
    const way = units.find((u) => u.way === 'kilo')!;
    expect(way).toMatchObject({ baseQty: 1000, priceCentavos: 18000, anyAmount: true });

    let cart = addToCart([], id, 'Hotdog', units.find((u) => !u.way)!);
    cart = addToCart(cart, id, 'Hotdog', optionForWay({ label: 'kilo', priceCentavos: 18000, anyAmount: true }, 500));
    expect(cartTotal(cart)).toBe(800 + 9000);
    const saleId = await store.recordSale({ payment: 'cash', userName: 'Owner', lines: toSaleLines(cart) });

    const report = await store.periodReport({ kind: 'last', days: 1 });
    expect(report).toMatchObject({ salesCentavos: 9800, profitCentavos: 300 + 1500 });
    // Only the piece left the count, which is not shown for this item anyway.
    expect((await one(id)).stock).toBe(-1);

    await store.voidSale(saleId, 'Wrong');
    expect((await one(id)).stock).toBe(0);
    const back = refreshCart(fromSale(await store.saleLines(saleId), units), units);
    expect(back.removed).toEqual([]);
    expect(cartTotal(back.cart)).toBe(9800);
    expect(back.cart.map((line) => line.label)).toEqual(['piece', '0.5 kilo']);
  });

  test('a new price for the kilo re-prices an unfinished sale, and a removed way drops it', async () => {
    const id = await store.addProduct(hotdog);
    const cart = addToCart([], id, 'Hotdog', optionForWay({ label: 'kilo', priceCentavos: 18000, anyAmount: true }, 750));
    expect(cartTotal(cart)).toBe(13500);
    const units = await store.listSellUnits();
    const dearer = units.map((u) => (u.way ? { ...u, priceCentavos: 20000 } : u));
    expect(cartTotal(refreshCart(cart, dearer).cart)).toBe(15000);
    expect(refreshCart(cart, units.filter((u) => !u.way)).removed).toEqual(['Hotdog']);
  });

  test('a way is never taken for the single piece of a deal', async () => {
    const id = await store.addProduct({ ...hotdog, pricing: { name: '', deals: [[1, 800], [3, 2000]] } });
    const units = await store.listSellUnits();
    expect(units.filter((u) => u.pool).map((u) => u.label)).toEqual(['piece']);
    expect((await one(id)).priceCentavos).toBe(800);
  });
});

describe('items that are only checked', () => {
  test('a mark shows, and buying takes it away', async () => {
    const id = await store.addProduct(hotdog);
    await store.markStock(id, 'out');
    expect(await one(id)).toMatchObject({ tracking: 'check', mark: 'out' });
    await store.recordRestock({ place: 'Market', lines: [], cleared: [id] });
    expect((await one(id)).mark).toBe('ok');
    expect(await store.recentRestocks()).toEqual([]);
  });

  test('buying with an amount makes that the cost, however much the app thinks is left', async () => {
    const id = await store.addProduct({ ...hotdog, cost: undefined, opening: { qty: 50, paidCentavos: 25000 } });
    await store.markStock(id, 'low');
    await store.recordRestock({
      place: 'Market',
      lines: [{ productId: id, label: 'other size', count: 1, packQty: 20, packCostCentavos: 12000 }],
    });
    expect((await one(id)).mark).toBe('ok');
    const { inventory } = await store.getProduct(id);
    expect(inventory.unitCentavos / inventory.unitQty).toBe(600);
  });

  test('they are not suggested for buying, and a counted item still is', async () => {
    const id = await store.addProduct({ ...hotdog, lowStockQty: 5 });
    const cokeId = await store.addProduct({ ...coke, lowStockQty: 20 });
    await store.markStock(id, 'out');
    await store.suggestShopping(100000);
    expect((await store.listShopping()).map((item) => item.productId)).toEqual([cokeId]);
  });
});

describe('what the family takes', () => {
  test('leaves the stock and its value, and is not counted as demand', async () => {
    const id = await store.addProduct(coke);
    await store.takeHome(id, 3);
    expect((await store.getProduct(id)).inventory).toMatchObject({ qty: 7, valueCentavos: 7000 });
    clock += 10 * DAY;
    expect((await store.outlook()).find((p) => p.id === id)!.avgPerDay).toBeNull();
    expect((await store.periodReport({ kind: 'last', days: 30 })).salesCentavos).toBe(0);
    await expect(store.takeHome(id, 0)).rejects.toThrow('how many');
  });
});

describe('other phones and older data', () => {
  test('ways and marks reach a second phone', async () => {
    const id = await store.addProduct(hotdog);
    await store.markStock(id, 'low');
    const other = await open();
    await other.shop.joinShop(store.shop.id());
    await other.shop.receive((await store.shop.next(500)).changes);
    expect((await other.listSellUnits()).map((u) => u.way)).toEqual([undefined, 'kilo']);
    expect((await other.listProducts())[0]).toMatchObject({ tracking: 'check', mark: 'low' });
  });

  test('a phone on the version before keeps its products, all counted', async () => {
    const db = memoryDb();
    for (const step of MIGRATIONS.slice(0, 6)) await db.exec(step);
    await db.exec('PRAGMA user_version = 6');
    const common = "'o1', 'st', 'd', 1, 1, 1, NULL";
    await db.run(`INSERT INTO products (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, name, category, baseUnit, lowStockQty) VALUES (${common}, 'Old egg', 'Food', 'piece', 0)`);
    await db.run(`INSERT INTO settings (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, key, value) VALUES ('s1', 'st', 'd', 1, 1, 1, NULL, 'storeId', 'st')`);
    await db.run(`INSERT INTO settings (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, key, value) VALUES ('s2', 'st', 'd', 2, 1, 1, NULL, 'deviceId', 'd')`);
    const old = await open(db);
    expect((await old.listProducts())[0]).toMatchObject({ name: 'Old egg', tracking: null, mark: null });
    expect((await old.shop.next(100)).changes.schemaVersion).toBe(SCHEMA_VERSION);
  });
});
