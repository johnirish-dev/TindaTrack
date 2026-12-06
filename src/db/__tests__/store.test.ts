/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { heldFor, owedBy } from '../../logic/utang';
import { migrate } from '../schema';
import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';
import type { Db } from '../types';

let db: Db;
let store: Store;
let id = 0;
const options = { newId: () => `id${(id += 1)}`, now: () => 1000 };

beforeEach(async () => {
  db = memoryDb();
  store = await openStore(db, options);
});

const addNoodles = () =>
  store.addProduct({
    name: 'Noodles',
    category: 'Pagkain',
    baseUnit: 'piece',
    lowStockQty: 6,
    units: [{ label: 'piraso', baseQty: 1, priceCentavos: 1500, barcodes: ['036000291452'] }],
    opening: { qty: 10, paidCentavos: 12500 },
  });

const line = (productId: string, baseQty: number) => ({
  productId,
  label: 'piraso',
  count: baseQty,
  baseQty,
  totalCentavos: 1500 * baseQty,
});

const stockOf = async (productId: string) => (await store.listProducts()).find((p) => p.id === productId)?.stock;
const rows = (table: string) => db.all<Record<string, unknown>>(`SELECT * FROM ${table} ORDER BY seq`);

describe('database', () => {
  test('opening again keeps the data and the store id', async () => {
    await addNoodles();
    const again = await openStore(db, options);
    expect(await again.listProducts()).toHaveLength(1);
    expect((await rows('settings')).filter((r) => r.key === 'storeId')).toHaveLength(1);
    await expect(migrate(db)).resolves.toBeUndefined();
  });

  test('finds a barcode in either form, and refuses a duplicate', async () => {
    const productId = await addNoodles();
    expect(await store.findByBarcode('0036000291452')).toMatchObject({ productId });
    await expect(addNoodles()).rejects.toThrow();
    // The failed attempt left nothing behind.
    expect(await store.listProducts()).toHaveLength(1);
  });

  test('lists products with stock and the first selling price', async () => {
    await addNoodles();
    expect(await store.listProducts()).toMatchObject([{ name: 'Noodles', stock: 10, priceCentavos: 1500, unitLabel: 'piraso' }]);
  });

  test('changing a product keeps its stock and moves its barcode', async () => {
    const productId = await addNoodles();
    const before = await store.getProduct(productId);
    expect(before.units[0].barcodes).toEqual(['0036000291452']);
    const piece = { id: before.units[0].id, label: 'piraso', baseQty: 1, priceCentavos: 1600 };
    const box = { label: 'box 12', baseQty: 12, priceCentavos: 18000, barcodes: ['036000291452'] };
    await store.updateProduct(productId, { name: 'Bago', category: 'Pagkain', baseUnit: 'piece', lowStockQty: 6, units: [piece, box] });
    const after = await store.getProduct(productId);
    expect(after.units.map((u) => [u.label, u.priceCentavos, u.barcodes.length])).toEqual([['piraso', 1600, 0], ['box 12', 18000, 1]]);
    expect(await stockOf(productId)).toBe(10);
    expect(after.inventory).toMatchObject({ unitCentavos: 12500, unitQty: 10 });
  });

  test('refuses to mix pieces and grams, or to reuse a barcode', async () => {
    const productId = await addNoodles();
    const units = [{ label: '1 kilo', baseQty: 1000, priceCentavos: 5000 }];
    await expect(
      store.updateProduct(productId, { name: 'Noodles', category: 'x', baseUnit: 'gram', lowStockQty: 0, units }),
    ).rejects.toThrow('Piece/kilo');
    await expect(addNoodles()).rejects.toThrow('already used by Noodles');
  });

  test('a size left out of an update is removed with its barcode', async () => {
    const productId = await addNoodles();
    const box = { label: 'box', baseQty: 12, priceCentavos: 17000 };
    await store.updateProduct(productId, { name: 'Noodles', category: 'x', baseUnit: 'piece', lowStockQty: 0, units: [box] });
    expect((await store.getProduct(productId)).units.map((u) => u.label)).toEqual(['box']);
    expect(await store.findByBarcode('036000291452')).toBeUndefined();
  });

  test('a backup with a removed product restores, and the reused barcode finds the new one', async () => {
    await store.removeProduct(await addNoodles());
    const live = await addNoodles();
    await store.restore(await store.exportData(false));
    expect(await store.findByBarcode('036000291452')).toMatchObject({ productId: live });
  });

  test('a removed product is hidden and frees its barcode', async () => {
    const productId = await addNoodles();
    await store.removeProduct(productId);
    expect(await store.listProducts()).toEqual([]);
    await expect(addNoodles()).resolves.toBeTruthy();
  });

  test('a sale saves its cost and takes stock', async () => {
    const productId = await addNoodles();
    await store.recordSale({ payment: 'cash', userName: 'Ako', lines: [line(productId, 2), line(productId, 1)] });
    expect(await stockOf(productId)).toBe(7);
    expect((await rows('sale_lines')).map((r) => r.costCentavos)).toEqual([2500, 1250]);
  });

  test('the cost of later sales matches the full history', async () => {
    const productId = await addNoodles();
    const sell = (qty: number) => store.recordSale({ payment: 'cash', userName: 'Ako', lines: [line(productId, qty)] });
    const restock = (pesos: number) =>
      store.recordRestock({ place: 'x', lines: [{ productId, label: 'box', count: 1, packQty: 12, packCostCentavos: pesos * 100 }] });
    await sell(3);
    await sell(2);
    await restock(200);
    const saleId = await sell(4);
    await store.voidSale(saleId, 'mali');
    await sell(4);
    // A refused sale must not change what is remembered.
    await expect(store.recordSale({ payment: 'cash', userName: 'Ako', lines: [line(productId, 1), line(productId, 0)] })).rejects.toThrow();
    await sell(1);
    const costs = (await rows('sale_lines')).map((r) => r.costCentavos);
    // 5 left at 12.50 plus 12 for 200.00 is 262.50 for 17 pieces.
    expect(costs).toEqual([3750, 2500, 6176, 6176, 1544]);
  });

  test('refuses to sell a removed product, and saves nothing', async () => {
    const productId = await addNoodles();
    await store.removeProduct(productId);
    await expect(store.recordSale({ payment: 'cash', userName: 'Ako', lines: [line(productId, 1)] })).rejects.toThrow('removed');
    expect(await rows('sales')).toEqual([]);
  });

  test('restock adds stock, keeps the pack price and checks off the list', async () => {
    const productId = await addNoodles();
    await db.run(
      `INSERT INTO shopping_items (id, storeId, deviceId, seq, createdAt, updatedAt, productId, packs, packQty, packCostCentavos, boughtQty)
       VALUES ('s', 'x', 'x', 1, 1, 1, ?, 2, 12, 15000, 0)`,
      [productId],
    );
    await store.recordRestock({
      place: 'Puregold',
      lines: [{ productId, label: 'box', count: 1, packQty: 12, packCostCentavos: 15000 }],
    });
    expect(await stockOf(productId)).toBe(22);
    expect((await rows('restock_lines'))[0]).toMatchObject({ packQty: 12, packCostCentavos: 15000 });
    expect((await rows('shopping_items'))[0].boughtQty).toBe(12);
  });

  test('a count saves both what was counted and the difference', async () => {
    const productId = await addNoodles();
    await store.recordCount(productId, 7, 'Bilang');
    expect(await stockOf(productId)).toBe(7);
    expect((await rows('stock_movements')).at(-1)).toMatchObject({ qty: -3, countedQty: 7 });
  });

  test('voiding an utang sale returns stock and utang once', async () => {
    const productId = await addNoodles();
    const sukiId = await store.addSuki('Demo Suki');
    const saleId = await store.recordSale({ payment: 'utang', sukiId, userName: 'Ako', lines: [line(productId, 2)] });
    expect(owedBy(await store.utangOf(sukiId))).toBe(3000);

    await store.voidSale(saleId, 'mali');
    expect(await stockOf(productId)).toBe(10);
    expect(owedBy(await store.utangOf(sukiId))).toBe(0);
    await expect(store.voidSale(saleId, 'ulit')).rejects.toThrow();
  });

  test('a paid utang sale cannot be voided before the payment', async () => {
    const productId = await addNoodles();
    const sukiId = await store.addSuki('Demo Suki');
    const saleId = await store.recordSale({ payment: 'utang', sukiId, userName: 'Ako', lines: [line(productId, 2)] });
    await store.payUtang(sukiId, 3000);
    await expect(store.voidSale(saleId, 'mali')).rejects.toThrow();
    expect(await stockOf(productId)).toBe(8);
  });

  test('left money stays apart until the user uses it', async () => {
    const productId = await addNoodles();
    const sukiId = await store.addSuki('Demo Suki');
    await store.recordSale({ payment: 'utang', sukiId, userName: 'Ako', lines: [line(productId, 2)] });
    await store.leaveMoney(sukiId, 5000);
    expect(owedBy(await store.utangOf(sukiId))).toBe(3000);

    await store.takeMoney(sukiId, 1000);
    await store.useLeftMoneyForUtang(sukiId, 3000);
    const entries = await store.utangOf(sukiId);
    expect([owedBy(entries), heldFor(entries)]).toEqual([0, 1000]);
    await expect(store.takeMoney(sukiId, 2000)).rejects.toThrow();
    const deposit = entries.find((e) => e.type === 'deposit')!;
    await expect(store.undoUtang(deposit.id, 'mali')).rejects.toThrow();
  });

  test('the database itself refuses a second undo', async () => {
    const sukiId = await store.addSuki('Demo Suki');
    await store.leaveMoney(sukiId, 5000);
    const [deposit] = await store.utangOf(sukiId);
    await store.undoUtang(deposit.id, 'mali');
    await expect(store.undoUtang(deposit.id, 'ulit')).rejects.toThrow();
    await expect(
      db.run(
        `INSERT INTO utang_entries (id, storeId, deviceId, seq, createdAt, updatedAt, sukiId, type, amountCentavos, at, reversesId)
         VALUES ('z', 'x', 'x', 9, 1, 1, ?, 'deposit', -5000, 1, ?)`,
        [sukiId, deposit.id],
      ),
    ).rejects.toThrow();
  });
});
