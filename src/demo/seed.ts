/**
 * Fills an empty demo database with 30 days of fake activity. The same "random"
 * numbers are used every time, and everything is saved in one transaction.
 */
import { openStore, type NewSale } from '../db/store';
import type { Db } from '../db/types';
import { addDays, manilaDay } from '../logic/time';
import { DEMO_PRODUCTS } from './products';

const DAYS = 30;
const HOUR = 60 * 60 * 1000;
/** This one is never restocked, so the forecast has a sold-out item. */
const SOLD_OUT = 'Sardinas';
/** This one is added only 4 days ago: "not enough data". */
const NEW_ITEM = 'Choco drink sachet';

function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedDemo(db: Db, newId: () => string, now: number): Promise<void> {
  await openStore(db, { newId, now: () => now });

  await db.transaction(async (tx) => {
    let clock = now;
    const inside: Db = { ...tx, transaction: (work) => work(tx) };
    const store = await openStore(inside, { newId, now: () => clock });
    if ((await store.listProducts()).length > 0) throw new Error('May demo data na');

    const random = randomFrom(2026);
    const today = manilaDay(now);
    const timeOn = (daysAgo: number, hour: number) =>
      Math.min(now, Date.parse(`${addDays(today, -daysAgo)}T00:00:00+08:00`) + Math.round(hour * HOUR));

    const items: { id: string; stock: number; demo: (typeof DEMO_PRODUCTS)[number]; from: number }[] = [];
    async function add(demo: (typeof DEMO_PRODUCTS)[number], daysAgo: number) {
      clock = timeOn(daysAgo, 6);
      const packs = demo.product.name === SOLD_OUT ? 13 : 2;
      const qty = demo.packQty * packs;
      const id = await store.addProduct({
        ...demo.product,
        opening: { qty, paidCentavos: demo.packCost * packs, at: clock },
      });
      items.push({ id, stock: qty, demo, from: daysAgo });
    }
    for (const demo of DEMO_PRODUCTS) {
      if (demo.product.name !== NEW_ITEM) await add(demo, DAYS + 1);
    }

    const suki = [];
    for (const name of ['Demo Suki A', 'Demo Suki B', 'Demo Suki C']) suki.push(await store.addSuki(name));

    let lastCashSale = '';
    for (let daysAgo = DAYS; daysAgo >= 0; daysAgo--) {
      if (daysAgo === 4) await add(DEMO_PRODUCTS.find((d) => d.product.name === NEW_ITEM)!, 4);

      // Morning restock of whatever is low.
      const low = items.filter((i) => i.demo.product.name !== SOLD_OUT && i.stock < i.demo.packQty / 2);
      if (low.length > 0) {
        clock = timeOn(daysAgo, 6.5);
        const lines = low.map((item) => {
          const { demo } = item;
          const perSale = demo.product.units[0].baseQty;
          const count = Math.max(1, Math.ceil((demo.salesPerDay * perSale * 5) / demo.packQty));
          item.stock += count * demo.packQty;
          return { productId: item.id, label: demo.packLabel, count, packQty: demo.packQty, packCostCentavos: demo.packCost };
        });
        await store.recordRestock({ place: 'Demo grocery', at: clock, lines });
      }

      // One line for each thing a customer buys.
      const wanted: NewSale['lines'] = [];
      for (const item of items) {
        // Only rice is often bought by the whole kilo; sugar and oil nearly never.
        const sizes = item.demo.product.units.filter(
          (unit) => unit.priceCentavos && (unit.baseQty !== 1000 || item.demo.product.name === 'Bigas'),
        );
        const times = Math.round(item.demo.salesPerDay * (0.5 + random()));
        for (let i = 0; i < times; i++) {
          const unit = sizes[Math.floor(random() * sizes.length)];
          if (item.stock < unit.baseQty) continue;
          item.stock -= unit.baseQty;
          wanted.push({ productId: item.id, label: unit.label, count: 1, baseQty: unit.baseQty, totalCentavos: unit.priceCentavos! });
        }
      }
      wanted.sort(() => random() - 0.5);

      // Group them into customers of one to six things.
      let customer = 0;
      for (let start = 0; start < wanted.length; customer++) {
        const lines = wanted.slice(start, start + 1 + Math.floor(random() * 6));
        start += lines.length;
        clock = timeOn(daysAgo, 7 + Math.min(12, customer * 0.25));
        const onUtang = random() < 0.08;
        const sukiId = onUtang ? suki[Math.floor(random() * suki.length)] : undefined;
        const saleId = await store.recordSale({ payment: onUtang ? 'utang' : 'cash', sukiId, userName: 'Demo', at: clock, lines });
        if (!onUtang) lastCashSale = saleId;
      }

      // Suki A pays every ten days.
      if (daysAgo === 20 || daysAgo === 10) {
        clock = timeOn(daysAgo, 19);
        await store.payUtang(suki[0], 5000);
      }
    }

    clock = now;
    await store.leaveMoney(suki[2], 10000, 'Demo');
    await store.voidSale(lastCashSale, 'Demo: mali ang pindot');
  });
}
