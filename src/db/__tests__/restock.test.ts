/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { openStore, RESTOCK_DRAFT, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

let store: Store;
let id = 0;
let clock = 1000;
const options = { newId: () => `r${(id += 1)}`, now: () => (clock += 1) };

beforeEach(async () => {
  store = await openStore(memoryDb(), options);
});

const add = () =>
  store.addProduct({
    name: 'Noodles',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 6,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 1500 }],
    opening: { qty: 10, paidCentavos: 12500 },
  });

const stockOf = async (productId: string) => (await store.listProducts()).find((p) => p.id === productId)?.stock;

describe('restocking', () => {
  test('adds stock, remembers the last pack price, and keeps the exact total', async () => {
    const productId = await add();
    await store.recordRestock({
      place: 'Market',
      lines: [{ productId, label: 'box', count: 3, packQty: 12, packCostCentavos: 5000, paidCentavos: 15001 }],
    });
    expect(await stockOf(productId)).toBe(46);
    expect(await store.lastPackCost(productId, 12)).toBe(5000);
    expect(await store.lastPackCost(productId, 6)).toBeUndefined();
    const [restock] = await store.recentRestocks();
    expect(restock.paidCentavos).toBe(15001);
    expect(restock.items).toContain('3 × Noodles (box)');
  });

  test('refuses an empty restock and a removed product', async () => {
    const productId = await add();
    await expect(store.recordRestock({ place: 'x', lines: [] })).rejects.toThrow('No items');
    await store.removeProduct(productId);
    await expect(
      store.recordRestock({ place: 'x', lines: [{ productId, label: 'box', count: 1, packQty: 12, packCostCentavos: 100 }] }),
    ).rejects.toThrow('removed');
  });

  test('clears the saved list in the same step', async () => {
    const productId = await add();
    await store.setSetting(RESTOCK_DRAFT, '{"lines":[1]}');
    await store.recordRestock({
      place: 'x',
      clearSetting: RESTOCK_DRAFT,
      lines: [{ productId, label: 'box', count: 1, packQty: 12, packCostCentavos: 9000 }],
    });
    expect(await store.getSetting(RESTOCK_DRAFT)).toBe('{}');
  });

  test('undo takes the stock back, keeps history, and ignores the undone price', async () => {
    const productId = await add();
    const restockId = await store.recordRestock({
      place: 'x',
      lines: [{ productId, label: 'box', count: 2, packQty: 12, packCostCentavos: 9000 }],
    });
    expect(await stockOf(productId)).toBe(34);
    await expect(store.voidRestock(restockId, ' ')).rejects.toThrow('reason');
    await store.voidRestock(restockId, 'Wrong item');
    expect(await stockOf(productId)).toBe(10);
    expect(await store.lastPackCost(productId, 12)).toBeUndefined();
    const [restock] = await store.recentRestocks();
    expect(restock.voidReason).toBe('Wrong item');
    await expect(store.voidRestock(restockId, 'again')).rejects.toThrow('already undone');
    // The average cost goes back to the opening cost.
    const product = await store.getProduct(productId);
    expect(product.inventory.qty).toBe(10);
    expect(product.inventory.valueCentavos).toBe(12500);
  });

  test('adds a pack size and a new price', async () => {
    const productId = await add();
    const unitId = await store.addPackSize(productId, 'box 12', 12);
    await expect(store.addPackSize(productId, 'BOX 12', 6)).rejects.toThrow('already');
    const product = await store.getProduct(productId);
    const pack = product.units.find((u) => u.id === unitId)!;
    expect([pack.isSale, pack.isPurchase, pack.baseQty]).toEqual([0, 1, 12]);
    const piece = product.units.find((u) => u.label === 'piece')!;
    await store.setUnitPrice(piece.id, 1700);
    expect((await store.getProduct(productId)).units.find((u) => u.id === piece.id)!.priceCentavos).toBe(1700);
    await expect(store.setUnitPrice(piece.id, 0)).rejects.toThrow('more than zero');
  });

  test('a count saves only the difference', async () => {
    const productId = await add();
    await store.recordCount(productId, 7, 'Stock count');
    expect(await stockOf(productId)).toBe(7);
  });
});
