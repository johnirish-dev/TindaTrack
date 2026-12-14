/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { fromSale, refreshCart, cartTotal, addToCart, toSaleLines, type CartLine } from '../../logic/cart';
import { parseBackup } from '../backup';
import { MIGRATIONS, SCHEMA_VERSION } from '../schema';
import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

let ids = 0;
let clock = 1000;
const open = (db = memoryDb()) => openStore(db, { newId: () => `x${(ids += 1)}`, now: () => (clock += 1) });

let store: Store;
beforeEach(async () => {
  store = await open();
});

const candy = (name: string, pricing: Parameters<Store['addProduct']>[0]['pricing']) => ({
  name,
  category: 'Candy',
  baseUnit: 'piece' as const,
  lowStockQty: 0,
  units: [{ label: 'piece', baseQty: 1, priceCentavos: 200, quickButton: true }],
  opening: { qty: 50, paidCentavos: 5000 },
  pricing,
});
const DEALS = [[1, 200], [3, 500]] as [number, number][];

/** Two candies in one new group. */
async function twoCandies() {
  const mint = await store.addProduct(candy('Mint', { name: 'Candy', deals: DEALS }));
  const [group] = await store.listPriceGroups();
  const fruit = await store.addProduct(candy('Fruit', { groupId: group.id, name: 'Candy', deals: DEALS }));
  return { mint, fruit, groupId: group.id };
}

async function cartOf(picks: [string, number][]): Promise<CartLine[]> {
  const units = await store.listSellUnits();
  let cart: CartLine[] = [];
  for (const [productId, times] of picks) {
    const unit = units.find((u) => u.productId === productId)!;
    for (let i = 0; i < times; i++) cart = addToCart(cart, productId, unit.name, unit);
  }
  return cart;
}

describe('price groups in the database', () => {
  test('a mixed sale is saved with lines that add up, and stock by piece', async () => {
    const { mint, fruit } = await twoCandies();
    expect(await store.listPriceGroups()).toMatchObject([{ name: 'Candy', products: 2 }]);
    const cart = await cartOf([[mint, 4], [fruit, 3]]);
    expect(cartTotal(cart)).toBe(1200);
    const saleId = await store.recordSale({ payment: 'cash', userName: 'Owner', lines: toSaleLines(cart) });
    const lines = await store.saleLines(saleId);
    expect(lines.reduce((sum, line) => sum + line.totalCentavos, 0)).toBe(1200);
    expect((await store.periodReport({ kind: 'last', days: 1 })).salesCentavos).toBeGreaterThanOrEqual(0);
    const stock = Object.fromEntries((await store.listProducts()).map((p) => [p.name, p.stock]));
    expect(stock).toEqual({ Mint: 46, Fruit: 47 });

    // Undone, the items come back priced by the group again.
    await store.voidSale(saleId, 'Wrong');
    const units = await store.listSellUnits();
    const back = refreshCart(fromSale(await store.saleLines(saleId), units), units).cart;
    expect(cartTotal(back)).toBe(1200);
  });

  test('changing the group changes every product in it', async () => {
    const { mint, fruit, groupId } = await twoCandies();
    await store.updateProduct(mint, {
      ...candy('Mint', { groupId, name: 'Candy', deals: [[1, 300], [3, 700]] }),
      units: [{ ...(await unitOf(mint)), priceCentavos: 300 }],
      opening: undefined,
    });
    const units = await store.listSellUnits();
    expect(units.map((u) => [u.name, u.priceCentavos, u.pool?.deals])).toEqual([
      ['Fruit', 300, [[1, 300], [3, 700]]],
      ['Mint', 300, [[1, 300], [3, 700]]],
    ]);
    expect((await store.getProduct(fruit)).units[0].priceCentavos).toBe(300);
  });

  test('a new price for one piece, from the restock suggestions, is the group price too', async () => {
    const { mint } = await twoCandies();
    await store.setUnitPrice((await unitOf(mint)).id, 250);
    const units = await store.listSellUnits();
    expect(units.every((u) => u.priceCentavos === 250 && u.pool!.deals[0][1] === 250)).toBe(true);
  });

  test("a product's own deal stays out of the list of groups, and can be taken away", async () => {
    const coke = await store.addProduct(candy('Coke', { name: '', deals: [[1, 200], [6, 1100]] }));
    expect(await store.listPriceGroups()).toEqual([]);
    expect(cartTotal(await cartOf([[coke, 7]]))).toBe(1300);
    await store.updateProduct(coke, { ...candy('Coke', null), units: [await unitOf(coke)], opening: undefined });
    expect(cartTotal(await cartOf([[coke, 7]]))).toBe(1400);
  });

  test('saving without saying anything about deals leaves them', async () => {
    const { mint } = await twoCandies();
    await store.updateProduct(mint, { ...candy('Mint 2', undefined), units: [{ ...(await unitOf(mint)), priceCentavos: 900 }], opening: undefined });
    const unit = (await store.listSellUnits()).find((u) => u.productId === mint)!;
    expect(unit).toMatchObject({ priceCentavos: 200, pool: { name: 'Candy' } });
  });

  test('bad deals are refused and nothing is saved', async () => {
    await expect(store.addProduct(candy('Bad', { name: 'x', deals: [[3, 500]] }))).rejects.toThrow('Check the deal');
    await expect(store.addProduct(candy('Bad', { name: 'x', deals: [[1, 200], [3, 500], [3, 600]] }))).rejects.toThrow('Check the deal');
    expect(await store.listProducts()).toEqual([]);
  });
});

async function unitOf(productId: string) {
  const unit = (await store.getProduct(productId)).units[0];
  return { id: unit.id, label: unit.label, baseQty: unit.baseQty, priceCentavos: unit.priceCentavos!, quickButton: true };
}

describe('groups on other phones, old data and backups', () => {
  test('a second phone gets the group and prices the same', async () => {
    await twoCandies();
    const other = await open();
    await other.shop.joinShop(store.shop.id());
    const { changes } = await store.shop.next(500);
    await other.shop.receive(changes);
    expect((await other.listSellUnits()).map((u) => u.pool)).toEqual((await store.listSellUnits()).map((u) => u.pool));
  });

  test('a phone on the version before upgrades, keeps its data and can then share groups', async () => {
    const db = memoryDb();
    for (const step of MIGRATIONS.slice(0, 5)) await db.exec(step);
    await db.exec('PRAGMA user_version = 5');
    const common = "'o1', 'st', 'd', 1, 1, 1, NULL";
    await db.run(`INSERT INTO products (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, name, category, baseUnit, lowStockQty) VALUES (${common}, 'Old egg', 'Food', 'piece', 0)`);
    await db.run(`INSERT INTO settings (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, key, value) VALUES ('s1', 'st', 'd', 1, 1, 1, NULL, 'storeId', 'st')`);
    await db.run(`INSERT INTO settings (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, key, value) VALUES ('s2', 'st', 'd', 2, 1, 1, NULL, 'deviceId', 'd')`);
    const old = await open(db);
    expect((await old.listProducts())[0].name).toBe('Old egg');
    await old.addProduct(candy('Mint', { name: 'Candy', deals: DEALS }));
    const { changes } = await old.shop.next(500);
    expect(changes.tables.products.map((row) => row.name).sort()).toEqual(['Mint', 'Old egg']);
    expect(changes.schemaVersion).toBe(SCHEMA_VERSION);
    expect(changes.tables.price_groups).toHaveLength(1);
  });

  test('a backup keeps the groups, and an older backup still restores', async () => {
    await twoCandies();
    const text = JSON.stringify(await store.exportData(false));
    const other = await open();
    await other.restore(parseBackup(text));
    expect((await other.listPriceGroups())[0]).toMatchObject({ name: 'Candy', products: 2 });

    const older = JSON.parse(text);
    older.schemaVersion = 5;
    delete older.tables.price_groups;
    for (const row of older.tables.products) delete row.priceGroupId;
    const third = await open();
    await third.restore(parseBackup(JSON.stringify(older)));
    expect(await third.listPriceGroups()).toEqual([]);
    expect(await third.listProducts()).toHaveLength(2);
  });
});
