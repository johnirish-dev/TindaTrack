/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { parseBackup } from '../backup';
import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

let id = 0;
let store: Store;
let productId: string;

const open = (prefix: string) => openStore(memoryDb(), { newId: () => `${prefix}${(id += 1)}`, now: () => 1000 });

const sell = (target: Store, qty: number) =>
  target.recordSale({
    payment: 'cash',
    userName: 'Ako',
    lines: [{ productId, label: 'piraso', count: qty, baseQty: qty, totalCentavos: 1500 * qty }],
  });

beforeEach(async () => {
  store = await open('a');
  productId = await store.addProduct({
    name: 'Noodles',
    category: 'Pagkain',
    baseUnit: 'piece',
    lowStockQty: 2,
    units: [{ label: 'piraso', baseQty: 1, priceCentavos: 1500, barcodes: ['036000291452'] }],
    opening: { qty: 10, paidCentavos: 12500 },
  });
  await store.addSuki('Demo Suki');
  await sell(store, 2);
});

const asText = async (source: Store) => JSON.stringify(await source.exportData(false));
const stockOf = async (target: Store) => (await target.listProducts())[0]?.stock;

describe('backup and restore', () => {
  test('another phone gets exactly the same data', async () => {
    const other = await open('b');
    await other.addSuki('Mapapalitan');
    const text = await asText(store);
    const ownDevice = await other.getSetting('deviceId');
    await other.restore(parseBackup(text));
    // The same data, but each phone keeps its own id.
    const sameData = async (source: Store) => {
      const backup = await source.exportData(false);
      backup.tables.settings = backup.tables.settings.filter((row) => row.key !== 'deviceId');
      return JSON.stringify(backup);
    };
    expect(await sameData(other)).toBe(await sameData(store));
    expect(await other.getSetting('deviceId')).toBe(ownDevice);
    expect(ownDevice).not.toBe(await store.getSetting('deviceId'));
    expect(await stockOf(other)).toBe(8);
    await sell(other, 1);
    expect(await stockOf(other)).toBe(7);
  });

  test('restoring forgets costs remembered from before', async () => {
    const backup = parseBackup(await asText(store));
    await store.recordRestock({
      place: 'x',
      lines: [{ productId, label: 'box', count: 1, packQty: 12, packCostCentavos: 99900 }],
    });
    await sell(store, 1);
    await store.restore(backup);
    await sell(store, 1);
    const { tables } = await store.exportData(false);
    expect(tables.sale_lines.at(-1)?.costCentavos).toBe(1250);
  });

  test('a bad row leaves the current data untouched', async () => {
    const backup = parseBackup(await asText(store));
    backup.tables.sales[0].payment = 'utangina';
    await sell(store, 1);
    await expect(store.restore(backup)).rejects.toThrow();
    expect(await stockOf(store)).toBe(7);
  });

  test('refuses unknown columns', async () => {
    const backup = parseBackup(await asText(store));
    backup.tables.suki[0]['name) VALUES (1); --'] = 'x';
    await expect(store.restore(backup)).rejects.toThrow();
    expect(await stockOf(store)).toBe(8);
  });

  test('rejects files that are not complete backups', async () => {
    const text = await asText(store);
    expect(() => parseBackup(text.slice(0, -20))).toThrow('damaged');
    expect(() => parseBackup('{"app":"iba"}')).toThrow('not a TindaTrack');
    expect(() => parseBackup(text.replace(/"schemaVersion":\d+/, '"schemaVersion":99'))).toThrow('newer');
    expect(() => parseBackup(text.replace('"sales":', '"nawala":'))).toThrow('damaged');
  });
});
