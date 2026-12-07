/**
 * @jest-environment node
 */
import { beforeEach, expect, test } from '@jest/globals';

import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

let store: Store;
let id = 0;
let clock = Date.parse('2026-12-07T04:00:00Z');

beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `e${(id += 1)}`, now: () => (clock += 1) });
});

async function addSale(sukiId: string) {
  const productId = await store.addProduct({
    name: 'Egg',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 900 }],
    opening: { qty: 10, paidCentavos: 7000 },
  });
  return store.recordSale({
    payment: 'utang',
    sukiId,
    userName: 'Owner',
    lines: [{ productId, label: 'piece', count: 1, baseQty: 1, totalCentavos: 900 }],
  });
}

test('marking as paid clears the debt but is not money received, and can be undone', async () => {
  const sukiId = await store.addSuki('Demo Suki');
  await store.addOldUtang(sukiId, 5000);
  await store.markPaid(sukiId);
  expect((await store.listBalances())[0].owedCentavos).toBe(0);
  expect((await store.dayReport()).utangPaidCentavos).toBe(0);
  await expect(store.markPaid(sukiId)).rejects.toThrow('Nothing is owed');
  const entry = (await store.sukiHistory(sukiId)).find((e) => e.type === 'payment')!;
  await store.undoUtang(entry.id, 'They paid after all');
  expect((await store.listBalances())[0].owedCentavos).toBe(5000);
});

test('erasing needs zero balances', async () => {
  const sukiId = await store.addSuki('Demo Suki');
  await store.addOldUtang(sukiId, 5000);
  await expect(store.eraseSuki(sukiId)).rejects.toThrow('still owe');
  await store.payUtang(sukiId, 6000);
  await expect(store.eraseSuki(sukiId)).rejects.toThrow('their money');
});

test('erasing removes the name and every typed word, keeping the totals', async () => {
  const sukiId = await store.addSuki('Zenaida Secret');
  await store.voidSale(await addSale(sukiId), 'typed-void-reason');
  await addSale(sukiId);
  await store.addOldUtang(sukiId, 5000, 'typed-old-note');
  await store.leaveMoney(sukiId, 100, 'typed-left-note');
  await store.takeMoney(sukiId, 100, 'typed-take-note');
  await store.payUtang(sukiId, 5000);
  const wrong = (await store.sukiHistory(sukiId)).find((e) => e.type === 'payment')!;
  await store.undoUtang(wrong.id, 'typed-undo-reason');
  await store.markPaid(sukiId);
  const before = await store.dayReport();

  await store.eraseSuki(sukiId);

  const everything = JSON.stringify(await store.exportData(false));
  expect(everything).not.toMatch(/Zenaida|typed-/);
  expect(await store.dayReport()).toEqual(before);
  expect(await store.listBalances()).toEqual([]);
  expect(await store.listSuki()).toEqual([]);
  await expect(store.leaveMoney(sukiId, 100)).rejects.toThrow('no longer exists');
  await expect(addSale(sukiId)).rejects.toThrow('no longer exists');
});

test('restoring an older backup does not bring an erased customer back', async () => {
  const settled = await store.addSuki('Zenaida Secret');
  await store.addOldUtang(settled, 5000, 'typed-note');
  const owing = await store.exportData(false);
  await store.payUtang(settled, 5000);
  const paid = await store.exportData(false);
  await store.eraseSuki(settled);

  await store.restore(paid);
  expect(JSON.stringify(await store.exportData(false))).not.toMatch(/Zenaida|typed-/);
  expect(await store.listBalances()).toEqual([]);

  // The older file still had the debt: it stays visible, without the name.
  await store.restore(owing);
  expect(JSON.stringify(await store.exportData(false))).not.toMatch(/Zenaida|typed-/);
  expect(await store.listBalances()).toMatchObject([{ name: 'Erased customer', owedCentavos: 5000 }]);
});
