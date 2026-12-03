/**
 * @jest-environment node
 */
import { beforeAll, describe, expect, test } from '@jest/globals';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import type { Db } from '../../db/types';
import { heldFor, owedBy } from '../../logic/utang';
import { DEMO_PRODUCTS } from '../products';
import { seedDemo } from '../seed';
import { summarize } from '../summary';

const NOW = Date.parse('2026-12-03T15:00:00+08:00');
let db: Db;
let store: Store;
let id = 0;
const newId = () => `id${(id += 1)}`;

beforeAll(async () => {
  db = memoryDb();
  await seedDemo(db, newId, NOW);
  store = await openStore(db, { newId, now: () => NOW });
}, 60000);

const one = async (sql: string) => (await db.all<{ n: number }>(sql))[0].n;

describe('demo data', () => {
  test('has the products, with a forecast to look at', async () => {
    const summary = await summarize(store, NOW);
    expect(summary.products).toBe(DEMO_PRODUCTS.length);
    expect(summary.openDays).toBe(14 + 17);
    expect(summary.notEnoughData).toEqual(['Choco drink sachet']);
    expect(summary.runningOut[0]).toEqual({ name: 'Sardinas', daysLeft: 0 });
  });

  test('has sales, none in the future, one of them undone', async () => {
    expect(await one('SELECT COUNT(*) AS n FROM sales')).toBeGreaterThan(300);
    expect(await one(`SELECT COUNT(*) AS n FROM sales WHERE at > ${NOW}`)).toBe(0);
    expect(await one('SELECT COUNT(*) AS n FROM sales WHERE voidedAt IS NOT NULL')).toBe(1);
  });

  test('sells above cost', async () => {
    expect(await one('SELECT COUNT(*) AS n FROM sale_lines WHERE costCentavos >= totalCentavos')).toBe(0);
  });

  test('has utang and left money that make sense', async () => {
    const suki = await db.all<{ id: string; name: string }>('SELECT id, name FROM suki ORDER BY name');
    const entries = await Promise.all(suki.map((s) => store.utangOf(s.id)));
    expect(suki.every((s) => s.name.startsWith('Demo '))).toBe(true);
    expect(entries.every((e) => owedBy(e) >= 0)).toBe(true);
    expect(entries.some((e) => owedBy(e) > 0)).toBe(true);
    expect(heldFor(entries[2])).toBe(10000);
  });

  test('will not load twice', async () => {
    await expect(seedDemo(db, newId, NOW)).rejects.toThrow();
  });
});
