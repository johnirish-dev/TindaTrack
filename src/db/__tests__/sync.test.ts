/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { MIGRATIONS, SYNCED_TABLES } from '../schema';
import type { Changes } from '../sync';
import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

jest.setTimeout(120000);

/** One shared clock for every phone, so "later" means the same to all of them. */
let clock = 0;
let ids = 0;

async function phone(name: string, join?: Store): Promise<Store> {
  const store = await openStore(memoryDb(), { newId: () => `${name}${(ids += 1)}`, now: () => (clock += 1) });
  if (join) await store.shop.joinShop(join.shop.id());
  return store;
}

/**
 * The middle man. Each phone sends its changes here once, and takes what the
 * others sent. Like the real thing, it keeps a numbered list of batches.
 */
let relay: Changes[] = [];
const taken = new WeakMap<Store, number>();

async function push(store: Store, limit = 50) {
  while (!(await store.shop.upToDate())) {
    const { changes, upTo } = await store.shop.next(limit);
    relay.push(changes);
    await store.shop.sent(upTo);
  }
}

async function pull(store: Store) {
  const mine = (await store.exportData(false)).tables.settings.find((row) => row.key === 'deviceId')!.value;
  for (let i = taken.get(store) ?? 0; i < relay.length; i++) {
    if (relay[i].deviceId !== mine) await store.shop.receive(relay[i]);
    taken.set(store, i + 1);
  }
}

/** One phone connects: sends what it has, then takes what it missed. */
async function sync(store: Store) {
  await push(store);
  await pull(store);
}

/** Two phones connect, one after the other, twice so each hears the other's reply. */
async function meet(x: Store, y: Store) {
  await sync(x);
  await sync(y);
  await sync(x);
}

/** What every phone should agree on: all shared rows (not their local order) and the figures. */
async function picture(store: Store) {
  const backup = await store.exportData(false);
  const rows = Object.fromEntries(
    SYNCED_TABLES.map((name) => [
      name,
      backup.tables[name].map((row) => ({ ...row, seq: 0 }) as Record<string, unknown>).sort((x, y) => String(x.id ?? '').localeCompare(String(y.id ?? ''))),
    ]),
  );
  const people = (await store.listBalances()).sort((x, y) => x.id.localeCompare(y.id));
  const products = (await store.listProducts()).map((p) => [p.id, p.stock]).sort();
  const report = await store.periodReport({ kind: 'last', days: 30 });
  return JSON.stringify({ rows, people, products, sales: report.salesCentavos, profit: report.profitCentavos });
}

const egg = (barcode?: string) => ({
  name: 'Egg',
  category: 'Food',
  baseUnit: 'piece' as const,
  lowStockQty: 0,
  units: [{ label: 'piece', baseQty: 1, priceCentavos: 900, barcodes: barcode ? [barcode] : [] }],
  opening: { qty: 20, paidCentavos: 14000 },
});

const sell = (store: Store, productId: string, count: number, extra: object = {}) =>
  store.recordSale({
    payment: 'cash',
    userName: 'Owner',
    lines: [{ productId, label: 'piece', count, baseQty: count, totalCentavos: 900 * count }],
    ...extra,
  });

/** The sizes of a saved product, as the form hands them back. */
const unitsOf = (product: Awaited<ReturnType<Store['getProduct']>>) =>
  product.units.map((unit) => ({
    id: unit.id,
    label: unit.label,
    baseQty: unit.baseQty,
    priceCentavos: unit.priceCentavos ?? undefined,
    isSale: !!unit.isSale,
    isPurchase: !!unit.isPurchase,
    quickButton: !!unit.quickButton,
    barcodes: unit.barcodes,
  }));

const renamed = (product: Awaited<ReturnType<Store['getProduct']>>, name: string) => ({
  name,
  category: product.category,
  baseUnit: product.baseUnit,
  lowStockQty: product.lowStockQty,
  source: product.source ?? undefined,
  units: unitsOf(product),
});

const stockOf = async (store: Store, productId: string) => (await store.listProducts()).find((p) => p.id === productId)!.stock;

let a: Store;
let b: Store;

beforeEach(async () => {
  relay = [];
  a = await phone('a');
  b = await phone('b', a);
});

describe('two phones of one shop', () => {
  test('what one phone records appears on the other, and selling there works', async () => {
    const eggId = await a.addProduct(egg('4800010001111'));
    await sell(a, eggId, 2);
    await meet(a, b);
    expect(await stockOf(b, eggId)).toBe(18);
    expect((await b.listSellUnits()).map((u) => u.name)).toContain('Egg');

    await sell(b, eggId, 3);
    await meet(a, b);
    expect(await stockOf(a, eggId)).toBe(15);
    expect(await picture(a)).toBe(await picture(b));
  });

  test('both sell at the same time while apart, and the stock adds up', async () => {
    const eggId = await a.addProduct(egg());
    await meet(a, b);
    await sell(a, eggId, 4);
    await sell(b, eggId, 5);
    await meet(a, b);
    expect(await stockOf(a, eggId)).toBe(11);
    expect(await stockOf(b, eggId)).toBe(11);
    expect((await a.periodReport({ kind: 'last', days: 7 })).salesCentavos).toBe(9 * 900);
    expect(await picture(a)).toBe(await picture(b));
  });

  test('sending the same rows again changes nothing', async () => {
    const eggId = await a.addProduct(egg());
    await sell(a, eggId, 1);
    const { changes } = await a.shop.next(500);
    await b.shop.receive(changes);
    const again = await b.shop.receive(changes);
    expect(again).toEqual({ added: 0, changed: 0 });
    expect(await stockOf(b, eggId)).toBe(19);
  });

  test('rows received are not sent back out as new changes', async () => {
    await a.addProduct(egg());
    await meet(a, b);
    expect(await b.shop.upToDate()).toBe(true);
  });

  test('the same sale undone on both phones puts the stock back once', async () => {
    const juan = await a.addSuki('Juan');
    const eggId = await a.addProduct(egg());
    const saleId = await sell(a, eggId, 6, { payment: 'utang', sukiId: juan });
    await meet(a, b);
    await a.voidSale(saleId, 'Wrong item');
    await b.voidSale(saleId, 'Wrong customer');
    await meet(a, b);
    expect(await stockOf(a, eggId)).toBe(20);
    expect(await stockOf(b, eggId)).toBe(20);
    expect((await a.listBalances())[0].owedCentavos).toBe(0);
    expect(await picture(a)).toBe(await picture(b));
    // Only one undo of each kind is left.
    const rows = (await a.exportData(false)).tables.stock_movements.filter((m) => m.reversesId);
    expect(rows).toHaveLength(1);
  });

  test('one payment undone on both phones is undone once, with its pair', async () => {
    const juan = await a.addSuki('Juan');
    await a.addOldUtang(juan, 5000);
    await a.payUtang(juan, 7000);
    await meet(a, b);
    const payment = (await a.sukiHistory(juan)).find((e) => e.type === 'payment')!;
    await a.undoUtang(payment.id, 'Wrong amount');
    await b.undoUtang(payment.id, 'Wrong customer');
    await meet(a, b);
    expect((await b.listBalances())[0]).toMatchObject({ owedCentavos: 5000, leftCentavos: 0 });
    expect(await picture(a)).toBe(await picture(b));
  });

  test('the same barcode on two new items: both are kept, and a scan finds the older on every phone', async () => {
    const first = await a.addProduct(egg('4800010001111'));
    const second = await b.addProduct({ ...egg('4800010001111'), name: 'Egg tray' });
    await meet(a, b);
    await meet(a, b);
    expect(await picture(a)).toBe(await picture(b));
    expect((await a.findByBarcode('4800010001111'))?.productId).toBe(first);
    expect((await b.findByBarcode('4800010001111'))?.productId).toBe(first);
    expect(await a.listProducts()).toHaveLength(2);
    expect(second).not.toBe(first);
    // Taking the older item off the list gives the barcode to the other.
    await a.removeProduct(first);
    await meet(a, b);
    expect((await b.findByBarcode('4800010001111'))?.productId).toBe(second);
  });

  test('an offline rename cannot bring back an erased name', async () => {
    const juan = await a.addSuki('Juan Dela Cruz');
    await meet(a, b);
    await b.renameSuki(juan, 'Juan D.');
    await a.eraseSuki(juan);
    await meet(a, b);
    const rows = (await b.exportData(false)).tables.suki;
    expect(rows[0]).toMatchObject({ name: 'Erased customer', note: null });
    expect(await picture(a)).toBe(await picture(b));
  });

  test('a customer erased on one phone but given utang on another is not lost', async () => {
    const juan = await a.addSuki('Juan');
    await meet(a, b);
    await a.eraseSuki(juan);
    await b.addOldUtang(juan, 1500, 'Juan owes');
    await meet(a, b);
    for (const store of [a, b]) {
      expect(await store.listBalances()).toEqual([
        expect.objectContaining({ name: 'Erased customer', owedCentavos: 1500 }),
      ]);
    }
    // What was typed about the erased customer is cleared on both.
    expect((await a.exportData(false)).tables.utang_entries.every((e) => e.note === null)).toBe(true);
    expect(await picture(a)).toBe(await picture(b));
  });

  test('a removed product stays removed, and a later edit elsewhere keeps its changes', async () => {
    const eggId = await a.addProduct(egg());
    await meet(a, b);
    await a.removeProduct(eggId);
    const before = await b.getProduct(eggId);
    await b.updateProduct(eggId, renamed(before, 'Egg large'));
    await meet(a, b);
    expect(await a.listProducts()).toHaveLength(0);
    expect(await picture(a)).toBe(await picture(b));
  });
});

describe('what is refused', () => {
  test('a phone of another shop, a newer app, or damaged data', async () => {
    const stranger = await phone('c');
    await stranger.addProduct(egg());
    const { changes } = await stranger.shop.next(100);
    await expect(a.shop.receive(changes)).rejects.toThrow('different shop');

    await a.addProduct(egg());
    const mine = (await a.shop.next(100)).changes;
    await expect(b.shop.receive({ ...mine, schemaVersion: 999 })).rejects.toThrow('newer TindaTrack');
    await expect(b.shop.receive({ ...mine, format: 0 })).rejects.toThrow('not shop data');
    await expect(b.shop.receive({ ...mine, tables: { products: [{ ...mine.tables.products[0], oops: 1 }] } })).rejects.toThrow('damaged');
    // A refused batch leaves nothing behind.
    expect(await b.listProducts()).toHaveLength(0);
  });

  test('only a phone with no records of its own can join a shop', async () => {
    const used = await phone('c');
    await used.addSuki('Someone');
    await expect(used.shop.joinShop(a.shop.id())).rejects.toThrow('own shop records');
  });

  test('settings and the shopping list stay on each phone', async () => {
    await a.setSetting('sellerName', 'Ana');
    await a.setSetting('cart', '[1]');
    await meet(a, b);
    expect(await b.getSetting('sellerName')).toBeUndefined();
    expect(await b.getSetting('cart')).toBeUndefined();
  });
});

/** A small repeatable stream of "random" numbers, so a failure can be run again. */
function seeded(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return Math.floor((state / 4294967296) * n);
  };
}

describe('many phones, many changes, any order', () => {
  test.each([1, 2, 3, 4, 5, 6])('seed %i: every phone ends up with the same shop', async (seed) => {
    const pick = seeded(seed);
    const phones = [a, b, await phone('c', a)];
    const codes = ['4800010000001', '4800010000002', '4800010000003'];
    const one = <T,>(list: T[]) => list[pick(list.length)];
    const quiet = (work: Promise<unknown>) => work.catch(() => {});

    for (let step = 0; step < 90; step++) {
      const p = one(phones);
      const products = await p.listProducts();
      const people = await p.listBalances();
      const action = pick(14);
      if (action === 0 || products.length === 0) {
        await quiet(p.addProduct({ ...egg(one(codes)), name: `Item ${step}` }));
      } else if (action <= 3) {
        const product = one(products);
        const who = people.length && pick(2) ? one(people) : null;
        await quiet(sell(p, product.id, 1 + pick(3), who ? { payment: 'utang', sukiId: who.id } : {}));
      } else if (action === 4) {
        const sales = await p.recentSales();
        if (sales.length) await quiet(p.voidSale(one(sales).id, 'Mistake'));
      } else if (action === 5) {
        await quiet(p.addSuki(`Customer ${step}`));
      } else if (action === 6 && people.length) {
        await quiet(p.addOldUtang(one(people).id, 100 * (1 + pick(50)), `note ${step}`));
      } else if (action === 7 && people.length) {
        await quiet(p.payUtang(one(people).id, 100 * (1 + pick(60))));
      } else if (action === 8 && people.length) {
        const who = one(people);
        const history = await p.sukiHistory(who.id);
        const charge = history.find((e) => e.type === 'charge' && e.unpaidCentavos);
        if (charge) await quiet(p.payUtangDay(who.id, new Date(charge.at + 8 * 3600000).toISOString().slice(0, 10)));
      } else if (action === 9 && people.length) {
        const history = await p.sukiHistory(one(people).id);
        const entry = history.find((e) => !e.saleId && e.undoneReason === null);
        if (entry) await quiet(p.undoUtang(entry.id, 'Mistake'));
      } else if (action === 10 && people.length) {
        await quiet(p.renameSuki(one(people).id, `Renamed ${step}`));
      } else if (action === 11 && people.length) {
        await quiet(p.eraseSuki(one(people).id));
      } else if (action === 12 && products.length) {
        const product = one(products);
        const before = await p.getProduct(product.id);
        await quiet(p.updateProduct(product.id, renamed(before, `${before.name}!`)));
      } else if (action === 13 && products.length > 2) {
        await quiet(p.removeProduct(one(products).id));
      }
      // Now and then two phones meet, in either direction.
      if (pick(6) === 0) {
        await sync(one(phones));
      }
    }

    // In the end everyone connects, in an order that differs for each seed, twice over.
    const order = [...phones].sort(() => pick(3) - 1);
    for (let round = 0; round < 2; round++) for (const x of order) await sync(x);
    const [first, ...others] = await Promise.all(phones.map(picture));
    for (const other of others) {
      if (other !== first) {
        // Say where they differ, so a failure can be understood.
        const [x, y] = [JSON.parse(first), JSON.parse(other)];
        const where: string[] = [];
        for (const key of Object.keys(x.rows)) {
          const [r, t] = [x.rows[key], y.rows[key]];
          if (JSON.stringify(r) !== JSON.stringify(t)) {
            where.push(`${key}: ${r.length} vs ${t.length} rows; first difference ${JSON.stringify(r.find((row: { id: string }, i: number) => JSON.stringify(row) !== JSON.stringify(t[i])))} / ${JSON.stringify(t.find((row: { id: string }, i: number) => JSON.stringify(row) !== JSON.stringify(r[i])))}`);
          }
        }
        for (const key of ['people', 'products', 'sales', 'profit']) {
          if (JSON.stringify(x[key]) !== JSON.stringify(y[key])) where.push(`${key}: ${JSON.stringify(x[key])} vs ${JSON.stringify(y[key])}`);
        }
        throw new Error(where.join('\n'));
      }
    }
  });
});

describe('a phone that already had data', () => {
  test('upgrades without losing rows, and its old records go out on the first sync', async () => {
    const db = memoryDb();
    for (const step of MIGRATIONS.slice(0, 4)) await db.exec(step);
    await db.exec('PRAGMA user_version = 4');
    const common = "'x', 'st', 'd', 1, 1, 1, NULL";
    await db.run(`INSERT INTO suki (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, name) VALUES (${common}, 'Old Ana')`);
    await db.run(`INSERT INTO settings (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, key, value) VALUES ('s1', 'st', 'd', 1, 1, 1, NULL, 'storeId', 'st')`);
    await db.run(`INSERT INTO settings (id, storeId, deviceId, seq, createdAt, updatedAt, deletedAt, key, value) VALUES ('s2', 'st', 'd', 2, 1, 1, NULL, 'deviceId', 'd')`);
    const old = await openStore(db, { newId: () => `o${(ids += 1)}`, now: () => (clock += 1) });
    expect((await old.listBalances())[0].name).toBe('Old Ana');
    expect(await old.shop.upToDate()).toBe(false);

    const joined = await phone('n');
    await joined.shop.joinShop('st');
    const { changes } = await old.shop.next(100);
    await joined.shop.receive(changes);
    expect((await joined.listBalances())[0].name).toBe('Old Ana');
  });
});
