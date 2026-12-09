/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { sortByDebt } from '../../logic/utang';
import { parseBackup } from '../backup';
import { MIGRATIONS } from '../schema';
import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

let store: Store;
let id = 0;
let clock = 1000;
// The clock stands still within a test unless moved, like two rows of one action.
const options = { newId: () => `u${(id += 1)}`, now: () => clock };

beforeEach(async () => {
  clock = 1000;
  store = await openStore(memoryDb(), options);
});

const balance = async (sukiId: string) => {
  const p = (await store.listBalances()).find((b) => b.id === sukiId)!;
  return [p.owedCentavos, p.leftCentavos];
};
const entry = async (sukiId: string, type: string, note?: string) =>
  (await store.sukiHistory(sukiId)).find((e) => e.type === type && (note === undefined || e.note === note))!;

describe('utang tab data', () => {
  test('old utang, rename and the oldest unpaid date', async () => {
    const ana = await store.addSuki('Demo Ana');
    const ben = await store.addSuki('Demo Ben');
    const cora = await store.addSuki('Demo Cora');
    await store.addOldUtang(ana, 5000, 'notebook');
    clock = 2000;
    await store.addOldUtang(ben, 9000);
    clock = 3000;
    await store.addOldUtang(ana, 1000);
    await expect(store.addOldUtang(ana, 0)).rejects.toThrow('more than zero');
    await expect(store.leaveMoney(ana, 0)).rejects.toThrow('more than zero');
    await store.renameSuki(cora, ' Demo Carla ');
    await expect(store.renameSuki(cora, ' ')).rejects.toThrow('name');

    const names = async (by: 'biggest' | 'oldest') => sortByDebt(await store.listBalances(), by).map((p) => p.name);
    expect(await names('biggest')).toEqual(['Demo Ben', 'Demo Ana', 'Demo Carla']);
    expect(await names('oldest')).toEqual(['Demo Ana', 'Demo Ben', 'Demo Carla']);
    // Paying the first charge makes Ana's oldest debt the newer one.
    await store.payUtang(ana, 5000);
    expect(await names('oldest')).toEqual(['Demo Ben', 'Demo Ana', 'Demo Carla']);
  });

  test.each(['payment', 'deposit'])('undoing the %s of an overpayment undoes both parts', async (type) => {
    const ana = await store.addSuki('Demo Ana');
    await store.addOldUtang(ana, 5000);
    await store.payUtang(ana, 8000);
    expect(await balance(ana)).toEqual([0, 3000]);
    await store.undoUtang((await entry(ana, type)).id, 'Wrong amount');
    expect(await balance(ana)).toEqual([5000, 0]);
    expect((await store.sukiHistory(ana)).filter((e) => e.undoneReason)).toHaveLength(2);
  });

  test.each(['payment', 'withdrawal'])('undoing the %s of paying from left money undoes both', async (type) => {
    const ana = await store.addSuki('Demo Ana');
    await store.addOldUtang(ana, 5000);
    await store.leaveMoney(ana, 4000);
    await store.useLeftMoneyForUtang(ana, 3000);
    expect(await balance(ana)).toEqual([2000, 1000]);
    await store.undoUtang((await entry(ana, type)).id, 'Wrong amount');
    expect(await balance(ana)).toEqual([5000, 4000]);
  });

  test('separate entries are undone one at a time', async () => {
    const ana = await store.addSuki('Demo Ana');
    await store.addOldUtang(ana, 5000);
    await store.payUtang(ana, 1000);
    await store.leaveMoney(ana, 700);
    await store.undoUtang((await entry(ana, 'deposit')).id, 'Wrong amount');
    expect(await balance(ana)).toEqual([4000, 0]);
  });

  test('blocks the whole undo when the extra money was already taken', async () => {
    const ana = await store.addSuki('Demo Ana');
    await store.addOldUtang(ana, 5000);
    await store.payUtang(ana, 8000);
    clock = 2000;
    await store.takeMoney(ana, 3000);
    await expect(store.undoUtang((await entry(ana, 'payment')).id, 'x')).rejects.toThrow('already taken');
    expect(await balance(ana)).toEqual([0, 0]);
  });
});

describe('paying the utang of one day', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const base = Date.UTC(2026, 11, 7, 2);

  test('pays that day only, can be undone, and the history says which are paid', async () => {
    const ana = await store.addSuki('Demo Ana');
    clock = base;
    await store.addOldUtang(ana, 5000);
    clock = base + 2 * DAY;
    await store.addOldUtang(ana, 3000, 'rice');
    await store.addOldUtang(ana, 700);
    await store.payUtangDay(ana, '2026-12-09', 'gcash');
    expect(await balance(ana)).toEqual([5000, 0]);
    const history = await store.sukiHistory(ana);
    expect(history.filter((e) => e.type === 'charge').map((e) => [e.amountCentavos, e.unpaidCentavos])).toEqual([
      [700, 0],
      [3000, 0],
      [5000, 5000],
    ]);
    expect(await entry(ana, 'payment')).toMatchObject({ amountCentavos: 3700, forDay: '2026-12-09', via: 'gcash' });
    await expect(store.payUtangDay(ana, '2026-12-09')).rejects.toThrow('Nothing is unpaid');
    await expect(store.payUtangDay(ana, '2026-12-08')).rejects.toThrow('Nothing is unpaid');

    await store.undoUtang((await entry(ana, 'payment')).id, 'Wrong day');
    expect(await balance(ana)).toEqual([8700, 0]);
    expect((await store.sukiHistory(ana)).find((e) => e.amountCentavos === 3000)!.unpaidCentavos).toBe(3000);
  });

  test('a plain payment still covers the oldest day first', async () => {
    const ben = await store.addSuki('Demo Ben');
    clock = base;
    await store.addOldUtang(ben, 5000);
    clock = base + 2 * DAY;
    await store.addOldUtang(ben, 3000);
    await store.payUtang(ben, 5000);
    const charges = (await store.sukiHistory(ben)).filter((e) => e.type === 'charge');
    expect(charges.map((e) => e.unpaidCentavos)).toEqual([3000, 0]);
  });

  test('a version 2 database gets the new column and keeps its rows', async () => {
    const db = memoryDb();
    await db.exec(MIGRATIONS[0]);
    await db.exec(MIGRATIONS[1]);
    await db.exec('PRAGMA user_version = 2');
    const common = "'x', 'st', 'd', 1, 1, 1, NULL";
    await db.run(`INSERT INTO suki (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, name) VALUES (${common}, 'Old Ana')`);
    await db.run(`INSERT INTO utang_entries (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, sukiId, type, amountCentavos, at)
      VALUES ('c1', 'st', 'd', 1, 1, 1, NULL, 'x', 'charge', 4000, ${base})`);
    const upgraded = await openStore(db, options);
    expect((await upgraded.listBalances())[0]).toMatchObject({ name: 'Old Ana', owedCentavos: 4000 });
    await upgraded.payUtangDay('x', '2026-12-07');
    expect((await upgraded.listBalances())[0].owedCentavos).toBe(0);
  });

  test('a backup made before this update still restores', async () => {
    const ana = await store.addSuki('Demo Ana');
    await store.addOldUtang(ana, 2000);
    const backup = JSON.parse(JSON.stringify(await store.exportData(false)));
    backup.schemaVersion = 2;
    for (const row of backup.tables.utang_entries) delete row.forDay;
    await store.restore(parseBackup(JSON.stringify(backup)));
    expect((await store.listBalances())[0].owedCentavos).toBe(2000);
  });
});
