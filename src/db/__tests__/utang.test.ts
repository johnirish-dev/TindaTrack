/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, test } from '@jest/globals';

import { sortByDebt } from '../../logic/utang';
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
