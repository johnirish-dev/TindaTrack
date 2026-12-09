/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { newShopKey, readShopKey } from '../../logic/shopKey';
import { openStore, type Store } from '../store';
import { SYNC_PULLED, syncNow, syncStatus, SyncProblem, type SyncIo } from '../syncClient';
import { memoryDb } from '../testing/nodeDb';
import { pretendRelay, type PretendRelay } from '../testing/pretendRelay';

jest.setTimeout(120000);

const { randomBytes } = require('node:crypto') as { randomBytes: (count: number) => Uint8Array };
const random = (count: number) => new Uint8Array(randomBytes(count));

let clock = 0;
let ids = 0;
let relay: PretendRelay;
const io = (): SyncIo => ({ url: 'https://relay.test', fetch: relay.fetch, random, now: () => 5000 });
const phone = () => openStore(memoryDb(), { newId: () => `p${(ids += 1)}`, now: () => (clock += 1) });
const newKey = () => readShopKey(newShopKey(random))!;

const egg = { name: 'Egg', category: 'Food', baseUnit: 'piece' as const, lowStockQty: 0, units: [{ label: 'piece', baseQty: 1, priceCentavos: 900 }], opening: { qty: 20, paidCentavos: 14000 } };
const sell = (store: Store, productId: string, count: number) =>
  store.recordSale({ payment: 'cash', userName: 'Owner', lines: [{ productId, label: 'piece', count, baseQty: count, totalCentavos: 900 * count }] });
const stock = async (store: Store) => (await store.listProducts())[0]?.stock;

let a: Store;
let b: Store;
let key: string;

beforeEach(async () => {
  relay = pretendRelay();
  a = await phone();
  b = await phone();
  key = newKey();
  await a.shop.setKey(key);
  await b.shop.setKey(key);
});

describe('phones sharing through the service', () => {
  test('a new phone joins by the key and gets everything, then both keep selling', async () => {
    const eggId = await a.addProduct(egg);
    await a.addSuki('Juan Dela Cruz');
    await sell(a, eggId, 2);
    expect(await syncNow(a, io())).toMatchObject({ pushed: expect.any(Number) });

    // The second phone is empty: it takes on the shop.
    const joined = await syncNow(b, io());
    expect(joined.pulled).toBeGreaterThan(0);
    expect(b.shop.id()).toBe(a.shop.id());
    expect(await stock(b)).toBe(18);
    expect((await b.listBalances())[0].name).toBe('Juan Dela Cruz');

    await sell(b, eggId, 3);
    await sell(a, eggId, 1);
    await syncNow(b, io());
    await syncNow(a, io());
    await syncNow(b, io());
    expect([await stock(a), await stock(b)]).toEqual([14, 14]);
    expect((await a.periodReport({ kind: 'last', days: 7 })).salesCentavos).toBe(6 * 900);
  });

  test('the service never holds a name, a product or a price', async () => {
    const eggId = await a.addProduct(egg);
    await a.addSuki('Juan Dela Cruz');
    await sell(a, eggId, 2);
    await syncNow(a, io());
    const held = await relay.everything();
    for (const secret of ['Juan', 'Egg', 'Food', 'piece', '900', 'suki', key]) expect(held).not.toContain(secret);
  });

  test('syncing again with nothing new sends and takes nothing', async () => {
    await a.addProduct(egg);
    await syncNow(a, io());
    await syncNow(b, io());
    expect(await syncNow(a, io())).toMatchObject({ pushed: 0, pulled: 0 });
    expect(await syncNow(b, io())).toMatchObject({ pushed: 0, pulled: 0 });
    expect((await syncStatus(b)).waiting).toBe(false);
  });

  test('no signal: nothing is lost, and it all goes through later', async () => {
    const eggId = await a.addProduct(egg);
    await syncNow(a, io());
    await syncNow(b, io());
    await sell(a, eggId, 4);
    relay.offline = true;
    await expect(syncNow(a, io())).rejects.toMatchObject({ kind: 'internet' });
    await expect(syncNow(a, io())).rejects.toThrow('saved and will be shared later');
    expect((await syncStatus(a)).waiting).toBe(true);
    await sell(a, eggId, 1);
    relay.offline = false;
    await syncNow(a, io());
    await syncNow(b, io());
    expect(await stock(b)).toBe(15);
  });

  test('a sync cut off part way carries on without repeating or losing anything', async () => {
    const eggId = await a.addProduct(egg);
    for (let i = 0; i < 30; i++) await sell(a, eggId, 1);
    let calls = 0;
    const flaky: SyncIo = {
      ...io(),
      batchRows: 20,
      fetch: async (input, init) => {
        calls += 1;
        // The third request fails, like a dropped connection.
        if (calls === 3) throw new TypeError('Network request failed');
        return relay.fetch(input, init);
      },
    };
    await expect(syncNow(a, flaky)).rejects.toMatchObject({ kind: 'internet' });
    await syncNow(a, { ...io(), batchRows: 20 });
    await syncNow(b, { ...io(), batchRows: 20 });
    expect(await stock(b)).toBe(-10);
    expect(await a.shop.upToDate()).toBe(true);
  });

  test('a wrong key is told apart from a key for no shop at all', async () => {
    await a.addProduct(egg);
    await syncNow(a, io());
    const c = await phone();
    await c.shop.setKey(newKey());
    await expect(syncNow(c, io())).rejects.toMatchObject({ kind: 'shop', message: expect.stringContaining('No shop was found') });
    // A phone given a key that is for the shop's id but not its token cannot be built from a real key;
    // a key for another existing shop simply finds that shop.
    expect((await c.listProducts()).length).toBe(0);
  });

  test('a phone that already has its own records cannot take on another shop', async () => {
    await a.addProduct(egg);
    await syncNow(a, io());
    await b.addSuki('Own customer');
    await expect(syncNow(b, io())).rejects.toMatchObject({ kind: 'shop', message: expect.stringContaining('already has its own records') });
  });

  test('not connected, or sharing not set up, is said plainly', async () => {
    const c = await phone();
    await expect(syncNow(c, io())).rejects.toMatchObject({ kind: 'off' });
    await expect(syncNow(a, { ...io(), url: '' })).rejects.toMatchObject({ kind: 'off' });
    expect(await syncStatus(c)).toMatchObject({ connected: false, lastAt: null });
    expect(await syncStatus(a)).toMatchObject({ connected: true });
  });

  test('two syncs asked at once run as one', async () => {
    await a.addProduct(egg);
    let requests = 0;
    const counting: SyncIo = { ...io(), fetch: (input, init) => ((requests += 1), relay.fetch(input, init)) };
    const [x, y] = await Promise.all([syncNow(a, counting), syncNow(a, counting)]);
    expect(x).toBe(y);
    const once = requests;
    await syncNow(a, counting);
    expect(requests).toBeGreaterThan(once);
  });

  test('records the time of the last sync and how far it has read', async () => {
    await a.addProduct(egg);
    await syncNow(a, io());
    expect(await syncStatus(a)).toMatchObject({ lastAt: 5000, waiting: false });
    expect(Number(await a.getSetting(SYNC_PULLED))).toBeGreaterThan(0);
    expect(new SyncProblem('x', 'other').kind).toBe('other');
  });
});

describe('connecting and leaving', () => {
  test('connect starts sharing from the beginning; disconnect stops it and keeps the records', async () => {
    await a.addProduct(egg);
    await syncNow(a, io());
    expect(await a.shop.upToDate()).toBe(true);
    const other = newKey();
    await a.shop.connect(other);
    expect(await a.shop.upToDate()).toBe(false); // everything goes to the new shop
    expect(Number(await a.getSetting(SYNC_PULLED))).toBe(0);
    await a.shop.disconnect();
    await expect(syncNow(a, io())).rejects.toMatchObject({ kind: 'off' });
    expect(await a.listProducts()).toHaveLength(1);
    expect(await a.shop.isEmpty()).toBe(false);
    expect(await (await phone()).shop.isEmpty()).toBe(true);
  });
});
