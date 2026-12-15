/**
 * All reading and writing of store data. Screens call these functions and
 * never write SQL themselves.
 */
import { readDeals, type Deal, type Pool } from '../logic/deals';
import { normalizeBarcode } from '../logic/barcode';
import { forecast, openDays } from '../logic/forecast';
import { assertWhole, divideRounded } from '../logic/money';
import { ONE } from '../logic/selling';
import { applyMovement, costOf, inventoryOf, type Inventory, type Movement } from '../logic/stock';
import { byHour, periodDays, periodSeries, type Amount, type Period } from '../logic/reports';
import { costOf as shareOf, stillNeeded, suggestList } from '../logic/shopping';
import { addDays, dayBounds, manilaDay } from '../logic/time';
import { ERASED, ERASED_NAME } from '../logic/merge';
import { reversalOf } from '../logic/undo';
import {
  assertCanUndo,
  assertCanWithdraw,
  heldFor,
  oldestUnpaidAt,
  unpaidByCharge,
  unpaidOnDay,
  owedBy,
  splitPayment,
  type UtangEntry,
  type UtangType,
} from '../logic/utang';
import { BACKUP_FORMAT, type Backup } from './backup';
import { migrate, SCHEMA_VERSION, TABLE_NAMES } from './schema';
import { SYNC_PULLED } from './syncClient';
import { apply, collect, isEmpty, pushedUpTo, setState, upToDate, type Changes } from './sync';
import type { Db, Sql, Value } from './types';

/** The setting that holds the unfinished sale. */
export const CART = 'cart';

/** The setting that holds this phone's shop key (checked, without dashes). Never shared between phones. */
export const SHOP_KEY = 'shopKey';

/** The setting that holds the unfinished restock list. */
export const RESTOCK_DRAFT = 'restockDraft';

/** Notes that mark the second row of a two-row action, so both are undone together. */
const EXTRA_NOTE = 'Extra from payment';
const USED_NOTE = 'Used to pay debt';
const FROM_LEFT_NOTE = 'From left money';
/** A debt given up on: it clears the balance but no money came in. */
export const WRITE_OFF_NOTE = 'Written off';
/** Set while erased text may still sit in unused space in the database file. */
const CLEANUP = 'cleanupPending';

/** Marks a pack size that was changed for one purchase only. */
export const ONE_OFF = 'other size';

export type Options = { newId: () => string; now: () => number };

export type NewUnit = {
  /** Set when changing a size that is already saved. */
  id?: string;
  label: string;
  baseQty: number;
  priceCentavos?: number;
  isSale?: boolean;
  isPurchase?: boolean;
  quickButton?: boolean;
  barcodes?: string[];
  /** Another way of selling: not measured against the stock, with its own cost. */
  separate?: boolean;
  costCentavos?: number | null;
  anyAmount?: boolean;
};

export type NewProduct = {
  name: string;
  category: string;
  baseUnit: 'piece' | 'gram';
  lowStockQty: number;
  /** Unset means it is bought. */
  source?: 'grown' | 'made';
  /** 'check' keeps no stock number. Unset leaves it as it is; null turns it off. */
  tracking?: 'check' | null;
  units: NewUnit[];
  /**
   * Deals for pieces, such as 3 for ₱5. Unset leaves them as they are; null
   * removes them. With `groupId` of a saved group, that group is changed for
   * all its products. An empty name is this product's own deal.
   */
  pricing?: { groupId?: string; name: string; deals: Deal[] } | null;
  /** Stock already on the shelf, and what it cost if known. */
  opening?: { qty: number; paidCentavos?: number; at?: number };
  /** What was paid for how much, when there is no opening stock to carry it. */
  cost?: { paidCentavos: number; forQty: number };
};

export type Service = 'cashin' | 'cashout' | 'load';

/** One size that can be sold, as the Benta screen needs it. */
export type SellRow = {
  productId: string;
  name: string;
  category: string;
  baseUnit: 'piece' | 'gram';
  unitId: string;
  label: string;
  baseQty: number;
  priceCentavos: number;
  quickButton: number;
  pool?: Pool;
  /** Set on another way of selling; baseQty is then 1000, for one of it. */
  way?: string;
  anyAmount?: boolean;
};

export type Mark = 'ok' | 'low' | 'out';

/** The latest mark of a product, as SQL; nothing when it was never marked. */
const MARK_OF = `(SELECT k.state FROM stock_marks k WHERE k.productId = p.id AND k.deletedAt IS NULL
  ORDER BY k.at DESC, k.createdAt DESC, k.id DESC LIMIT 1)`;

export type NewSale = {
  payment: 'cash' | 'utang';
  /** Only with cash: the money came by GCash. */
  via?: 'gcash';
  sukiId?: string;
  userName: string;
  at?: number;
  /** Empties the saved unfinished sale in the same step, so it cannot be sold twice. */
  clearCart?: boolean;
  lines: { productId: string; label: string; count: number; baseQty: number; totalCentavos: number; way?: string }[];
};

export type NewRestock = {
  place: string;
  at?: number;
  /** Empties this saved setting in the same step, so a saved list cannot be saved twice. */
  clearSetting?: string;
  lines: {
    productId: string;
    label: string;
    count: number;
    packQty: number;
    packCostCentavos: number;
    /** The exact total paid, when it is not count × packCostCentavos. */
    paidCentavos?: number;
  }[];
  /** Items only checked that were bought without saying how much: just no longer marked. */
  cleared?: string[];
};

type Row = Record<string, Value | boolean | undefined>;

/** Database nulls become "not there", which is what the calculations expect. */
function clean<T>(row: object): T {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)) as T;
}

export async function openStore(db: Db, { newId, now }: Options) {
  await migrate(db);

  const setting = async (sql: Sql, key: string) =>
    (await sql.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]))[0]?.value;

  let storeId = (await setting(db, 'storeId')) ?? '';
  let deviceId = (await setting(db, 'deviceId')) ?? '';

  /** Column names come only from this file, never from what a person types. */
  async function insert(tx: Sql, table: string, row: Row): Promise<string> {
    const time = now();
    const id = newId();
    const full: Row = { createdAt: time, updatedAt: time, ...row, id, storeId, deviceId };
    delete full.seq;
    const columns = Object.keys(full).filter((column) => full[column] !== undefined);
    const values = columns.map((column) => {
      const value = full[column] as Value | boolean;
      return typeof value === 'boolean' ? Number(value) : value;
    });
    await tx.run(
      `INSERT INTO ${table} (${columns.join(', ')}, seq)
       VALUES (${columns.map(() => '?').join(', ')}, (SELECT COALESCE(MAX(seq), 0) + 1 FROM ${table}))`,
      values,
    );
    return id;
  }

  if (!storeId) {
    storeId = newId();
    deviceId = newId();
    await db.transaction(async (tx) => {
      await insert(tx, 'settings', { key: 'storeId', value: storeId });
      await insert(tx, 'settings', { key: 'deviceId', value: deviceId });
    });
  }

  async function movementsOf(sql: Sql, productId: string): Promise<(Movement & { saleId?: string })[]> {
    const rows = await sql.all<object>(
      'SELECT * FROM stock_movements WHERE productId = ? AND deletedAt IS NULL ORDER BY at, seq',
      [productId],
    );
    return rows.map((row) => clean<Movement>(row));
  }

  async function utangOf(sql: Sql, sukiId: string): Promise<(UtangEntry & { saleId?: string })[]> {
    const rows = await sql.all<object>(
      'SELECT * FROM utang_entries WHERE sukiId = ? AND deletedAt IS NULL ORDER BY at, seq',
      [sukiId],
    );
    return rows.map((row) => clean<UtangEntry>(row));
  }

  /**
   * Running cost per product, so a sale need not re-read years of history.
   * Any other change to a product's stock forgets it, and so does a failed
   * save. This is correct only with one open store per database.
   */
  const running = new Map<string, { inventory: Inventory; lastAt: number }>();

  async function runningOf(tx: Sql, productId: string) {
    let known = running.get(productId);
    if (!known) {
      const history = await movementsOf(tx, productId);
      known = { inventory: inventoryOf(history), lastAt: history.at(-1)?.at ?? 0 };
      running.set(productId, known);
    }
    return known;
  }

  const write = <T>(work: (tx: Sql) => Promise<T>): Promise<T> =>
    db.transaction(work).catch((error) => {
      running.clear();
      throw error;
    });

  async function addEntry(tx: Sql, sukiId: string, type: UtangType, amountCentavos: number, extra: Row = {}) {
    const [live] = await tx.all('SELECT 1 FROM suki WHERE id = ? AND deletedAt IS NULL', [sukiId]);
    if (!live) throw new Error('This customer no longer exists');
    return insert(tx, 'utang_entries', { at: now(), ...extra, sukiId, type, amountCentavos });
  }

  /** A friendly message instead of the database's "UNIQUE constraint failed". */
  async function assertBarcodesFree(tx: Sql, units: NewUnit[], productId = '') {
    for (const code of units.flatMap((unit) => unit.barcodes ?? [])) {
      const [other] = await tx.all<{ name: string }>(
        `SELECT p.name FROM product_barcodes b JOIN products p ON p.id = b.productId
         WHERE b.storeId = ? AND b.barcode = ? AND b.deletedAt IS NULL AND b.productId <> ?`,
        [storeId, normalizeBarcode(code), productId],
      );
      if (other) throw new Error(`This barcode is already used by ${other.name}`);
    }
  }

  /** Adds the size, or changes it when it has an id. Barcodes become exactly those given. */
  /** The single piece a deal applies to: the first size of one that is sold. */
  const singleUnit = async (tx: Sql, productId: string) =>
    (
      await tx.all<{ id: string; priceCentavos: number | null }>(
        `SELECT id, priceCentavos FROM product_units WHERE productId = ? AND baseQty = 1 AND isSale = 1 AND separate = 0
         AND deletedAt IS NULL ORDER BY seq LIMIT 1`,
        [productId],
      )
    )[0];

  /** Keeps every product of a group at the group's price for one piece. */
  async function priceMembers(tx: Sql, groupId: string, centavos: number) {
    const members = await tx.all<{ id: string }>('SELECT id FROM products WHERE priceGroupId = ? AND deletedAt IS NULL', [groupId]);
    for (const { id } of members) {
      const unit = await singleUnit(tx, id);
      if (unit && unit.priceCentavos !== centavos) {
        await tx.run('UPDATE product_units SET priceCentavos = ?, updatedAt = ? WHERE id = ?', [centavos, now(), unit.id]);
      }
    }
  }

  /** Puts a product in a price group, makes one for it, or takes it out. */
  async function savePricing(tx: Sql, productId: string, baseUnit: string, pricing: NewProduct['pricing']) {
    if (pricing === undefined) return;
    let groupId: string | null = null;
    if (pricing && baseUnit === 'piece') {
      const deals = readDeals(JSON.stringify(pricing.deals));
      const single = deals.find(([count]) => count === 1);
      if (!single || deals.length !== pricing.deals.length || new Set(deals.map(([count]) => count)).size !== deals.length) {
        throw new Error('Check the deal prices');
      }
      if (!(await singleUnit(tx, productId))) throw new Error('Set the price for 1 piece first');
      const name = pricing.name.trim();
      const [saved] = pricing.groupId
        ? await tx.all<{ id: string }>('SELECT id FROM price_groups WHERE id = ? AND deletedAt IS NULL', [pricing.groupId])
        : [];
      if (saved) {
        groupId = saved.id;
        await tx.run('UPDATE price_groups SET name = ?, deals = ?, updatedAt = ? WHERE id = ?', [name, JSON.stringify(deals), now(), groupId]);
      } else {
        groupId = await insert(tx, 'price_groups', { name, deals: JSON.stringify(deals) });
      }
      await tx.run('UPDATE products SET priceGroupId = ?, updatedAt = ? WHERE id = ?', [groupId, now(), productId]);
      await priceMembers(tx, groupId, single[1]);
      return;
    }
    await tx.run('UPDATE products SET priceGroupId = NULL, updatedAt = ? WHERE id = ? AND priceGroupId IS NOT NULL', [now(), productId]);
  }

  async function saveUnit(tx: Sql, productId: string, { id, barcodes = [], ...unit }: NewUnit) {
    const full = { isSale: true, isPurchase: false, quickButton: false, ...unit };
    let unitId = id;
    if (unitId) {
      await tx.run(
        `UPDATE product_units SET label = ?, baseQty = ?, priceCentavos = ?, isSale = ?, isPurchase = ?,
           quickButton = ?, separate = ?, costCentavos = ?, anyAmount = ?, updatedAt = ? WHERE id = ? AND productId = ?`,
        [full.label, full.baseQty, full.priceCentavos ?? null, Number(full.isSale), Number(full.isPurchase),
          Number(full.quickButton), Number(!!full.separate), full.costCentavos ?? null, Number(!!full.anyAmount), now(),
          unitId, productId],
      );
    } else {
      unitId = await insert(tx, 'product_units', { ...full, productId });
    }
    for (const barcode of barcodes) {
      await insert(tx, 'product_barcodes', { productId, unitId, barcode: normalizeBarcode(barcode) });
    }
  }

  const addCost = (tx: Sql, productId: string, cost: NonNullable<NewProduct['cost']>) => {
    assertWhole(cost.paidCentavos, 'paidCentavos');
    assertWhole(cost.forQty, 'forQty');
    running.delete(productId);
    return insert(tx, 'stock_movements', {
      productId,
      type: 'count',
      qty: 0,
      countedQty: cost.forQty,
      paidCentavos: cost.paidCentavos,
      at: now(),
      reason: 'Cost entered',
    });
  };

  const removeBarcodes = (tx: Sql, productId: string) =>
    tx.run('UPDATE product_barcodes SET deletedAt = ?, updatedAt = ? WHERE productId = ? AND deletedAt IS NULL', [
      now(),
      now(),
      productId,
    ]);

  /**
   * Every product with its sales rate and the pack to buy: the one restocked
   * last, else a buying size, else one piece or kilo priced from the cost.
   */
  async function outlook() {
    const products = await db.all<{
      id: string;
      name: string;
      baseUnit: 'piece' | 'gram';
      lowStockQty: number;
      source: 'grown' | 'made' | null;
      madeFrom: string | null;
      tracking: 'check' | null;
      mark: Mark | null;
    }>(
      `SELECT p.id, p.name, p.baseUnit, p.lowStockQty, p.source, p.madeFrom, p.tracking, ${MARK_OF} AS mark
       FROM products p WHERE p.deletedAt IS NULL ORDER BY p.name`,
    );
    const rows = await db.all<{ productId: string }>('SELECT * FROM stock_movements WHERE deletedAt IS NULL ORDER BY at, seq');
    const moves = rows.map((row) => clean<Movement & { productId: string }>(row));
    const byProduct = new Map<string, Movement[]>();
    for (const move of moves) {
      const list = byProduct.get(move.productId) ?? [];
      list.push(move);
      byProduct.set(move.productId, list);
    }
    const bought = await db.all<{ productId: string; packQty: number; packCostCentavos: number; label: string }>(
      `SELECT l.productId, l.packQty, l.packCostCentavos, l.label FROM restock_lines l
       JOIN restocks r ON r.id = l.restockId WHERE r.voidedAt IS NULL AND r.deletedAt IS NULL AND l.packQty > 0
       ORDER BY r.at, r.seq, l.seq`,
    );
    const lastBought = new Map(bought.map((line) => [line.productId, line]));
    // The usual pack: a size changed for one purchase does not replace it.
    const usual = new Map(bought.filter((line) => line.label !== ONE_OFF).map((line) => [line.productId, line]));
    const buying = await db.all<{ productId: string; baseQty: number; label: string }>(
      'SELECT productId, baseQty, label FROM product_units WHERE isPurchase = 1 AND deletedAt IS NULL ORDER BY seq DESC',
    );
    const buyingSize = new Map(buying.map((unit) => [unit.productId, unit]));
    const earned = await db.all<{ productId: string; perUnit: number }>(
      `SELECT l.productId, SUM(l.totalCentavos - l.costCentavos) * 1.0 / SUM(l.baseQty) AS perUnit
       FROM sale_lines l JOIN sales s ON s.id = l.saleId
       WHERE l.costCentavos > 0 AND l.way IS NULL AND s.voidedAt IS NULL AND s.deletedAt IS NULL AND s.at >= ?
       GROUP BY l.productId`,
      [now() - 90 * 24 * 60 * 60 * 1000],
    );
    const perUnit = new Map(earned.map((row) => [row.productId, row.perUnit]));
    const open = openDays(moves);
    const time = now();

    return products.map((product) => {
      const history = byProduct.get(product.id) ?? [];
      const last = lastBought.get(product.id);
      const normal = usual.get(product.id);
      const size = normal ?? buyingSize.get(product.id);
      const packQty = (normal ? normal.packQty : buyingSize.get(product.id)?.baseQty) ?? (product.baseUnit === 'gram' ? 1000 : 1);
      const label = size?.label ?? (product.baseUnit === 'gram' ? 'kilo' : 'piece');
      let cost = 0;
      if (last) cost = Math.round((last.packCostCentavos * packQty) / last.packQty);
      else {
        const { costKnown, unitCentavos, unitQty } = inventoryOf(history);
        if (costKnown) cost = Math.round((unitCentavos * packQty) / unitQty);
      }
      const pack = cost > 0 ? { packQty, packCostCentavos: cost, label, estimated: !last } : null;
      return {
        ...product,
        ...forecast(history, open, time),
        pack,
        /** Null when no pack size is known yet. */
        usualQty: size ? packQty : null,
        usualLabel: label,
        profitPerUnit: perUnit.get(product.id) ?? 0,
      };
    });
  }

  async function totals(between: [number, number]) {
    const sold = 's.at >= ? AND s.at < ? AND s.voidedAt IS NULL AND s.deletedAt IS NULL';
    const [sales] = await db.all<{ count: number; total: number; utang: number; gcash: number }>(
      `SELECT COUNT(*) AS count, COALESCE(SUM(s.totalCentavos), 0) AS total,
         COALESCE(SUM(CASE WHEN s.via = 'gcash' THEN s.totalCentavos END), 0) AS gcash,
         COALESCE(SUM(CASE WHEN s.payment = 'utang' THEN s.totalCentavos END), 0) AS utang
       FROM sales s WHERE ${sold}`,
      between,
    );
    // A saved cost of zero means the cost was not known when it was sold.
    const [profit] = await db.all<{ profit: number; noCost: number }>(
      `SELECT COALESCE(SUM(CASE WHEN l.costCentavos > 0 OR p.source = 'grown' THEN l.totalCentavos - l.costCentavos END), 0) AS profit,
         COUNT(DISTINCT CASE WHEN l.costCentavos = 0 AND p.source IS NOT 'grown' THEN l.productId END) AS noCost
       FROM sale_lines l JOIN sales s ON s.id = l.saleId JOIN products p ON p.id = l.productId WHERE ${sold}`,
      between,
    );
    const [paid] = await db.all<{ paid: number }>(
      `SELECT COALESCE(SUM(e.amountCentavos), 0) AS paid FROM utang_entries e
       WHERE e.type = 'payment' AND e.at >= ? AND e.at < ? AND e.reversesId IS NULL AND e.deletedAt IS NULL
         AND COALESCE(e.note, '') <> ?
         AND NOT EXISTS (SELECT 1 FROM utang_entries r WHERE r.reversesId = e.id)`,
      [...between, WRITE_OFF_NOTE],
    );
    const [lent] = await db.all<{ total: number }>(
      `SELECT COALESCE(SUM(e.amountCentavos), 0) AS total FROM utang_entries e
       WHERE e.type = 'charge' AND e.via = 'lent' AND e.at >= ? AND e.at < ? AND e.reversesId IS NULL
         AND e.deletedAt IS NULL AND NOT EXISTS (SELECT 1 FROM utang_entries r WHERE r.reversesId = e.id)`,
      between,
    );
    const [fees] = await db.all<{ total: number }>(
      `SELECT COALESCE(SUM(feeCentavos), 0) AS total FROM services
       WHERE at >= ? AND at < ? AND voidedAt IS NULL AND deletedAt IS NULL`,
      between,
    );
    const top = await db.all<{ name: string; total: number }>(
      `SELECT p.name, SUM(l.totalCentavos) AS total FROM sale_lines l
       JOIN sales s ON s.id = l.saleId JOIN products p ON p.id = l.productId
       WHERE ${sold} GROUP BY l.productId ORDER BY total DESC, p.name LIMIT 5`,
      between,
    );
    return {
      salesCount: sales.count,
      salesCentavos: sales.total,
      utangGivenCentavos: sales.utang + lent.total,
      cashSalesCentavos: sales.total - sales.utang - sales.gcash,
      gcashSalesCentavos: sales.gcash,
      feesCentavos: fees.total,
      lentCentavos: lent.total,
      utangPaidCentavos: paid.paid,
      profitCentavos: profit.profit,
      productsWithoutCost: profit.noCost,
      top,
    };
  }

  async function putSetting(tx: Sql, key: string, value: string): Promise<void> {
    if ((await setting(tx, key)) === undefined) await insert(tx, 'settings', { key, value });
    else await tx.run('UPDATE settings SET value = ?, updatedAt = ? WHERE key = ?', [value, now(), key]);
  }

  /** Removes the name and everything typed about a customer. */
  async function scrubSuki(tx: Sql, sukiId: string, hide: boolean): Promise<void> {
    const time = now();
    await tx.run('UPDATE suki SET name = ?, note = NULL, deletedAt = ?, updatedAt = ? WHERE id = ?', [
      ERASED_NAME,
      hide ? time : null,
      time,
      sukiId,
    ]);
    // The app's own notes say how two rows belong together; typed ones go.
    const own = [EXTRA_NOTE, USED_NOTE, FROM_LEFT_NOTE, WRITE_OFF_NOTE];
    await tx.run('UPDATE utang_entries SET note = NULL, updatedAt = ? WHERE sukiId = ? AND note NOT IN (?, ?, ?, ?)', [
      time,
      sukiId,
      ...own,
    ]);
    await tx.run('UPDATE utang_entries SET reason = ?, updatedAt = ? WHERE sukiId = ? AND reason IS NOT NULL', [
      ERASED,
      time,
      sukiId,
    ]);
    await tx.run('UPDATE sales SET voidReason = ?, updatedAt = ? WHERE sukiId = ? AND voidReason IS NOT NULL', [
      ERASED,
      time,
      sukiId,
    ]);
    await tx.run(
      `UPDATE stock_movements SET reason = ?, updatedAt = ?
       WHERE reason IS NOT NULL AND saleId IN (SELECT id FROM sales WHERE sukiId = ?)`,
      [ERASED, time, sukiId],
    );
  }

  /**
   * Rewrites the file so erased text does not linger. A busy database leaves
   * the mark in place, and it is tried again the next time the app opens.
   */
  async function cleanUp(): Promise<void> {
    if ((await setting(db, CLEANUP)) !== 'yes') return;
    try {
      await db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE);');
      await db.transaction((tx) => putSetting(tx, CLEANUP, 'no'));
    } catch {
      // Left for next time.
    }
  }
  await cleanUp();

  return {
    outlook,

    /** The figures for one Manila day. Undone sales and entries are left out. */
    dayReport(day: string = manilaDay(now())) {
      return totals(dayBounds(day));
    },

    /** The same figures for the last `days` days, with the points of the graph. */
    rangeReport(days: number) {
      return this.periodReport({ kind: 'last', days });
    },

    /** The figures and graph points for the last days, one day, a month or a year. */
    async periodReport(period: Period) {
      const today = manilaDay(now());
      const { first, last } = periodDays(period, today);
      const between: [number, number] = [dayBounds(first)[0], dayBounds(last)[1]];
      const sold = 's.at >= ? AND s.at < ? AND s.voidedAt IS NULL AND s.deletedAt IS NULL';
      // A day is drawn by the hour; longer stretches are added up by day in the database.
      const day = "strftime('%Y-%m-%d', s.at / 1000 + 28800, 'unixepoch')";
      const hours = byHour(period);
      const sales = await db.all<Amount>(
        hours
          ? `SELECT s.at, s.totalCentavos AS centavos FROM sales s WHERE ${sold}`
          : `SELECT MIN(s.at) AS at, SUM(s.totalCentavos) AS centavos FROM sales s WHERE ${sold} GROUP BY ${day}`,
        between,
      );
      const profits = await db.all<Amount>(
        `SELECT ${hours ? 's.at' : 'MIN(s.at)'} AS at,
           ${hours ? '' : 'SUM('}l.totalCentavos - l.costCentavos${hours ? '' : ')'} AS centavos FROM sale_lines l
         JOIN sales s ON s.id = l.saleId JOIN products p ON p.id = l.productId
         WHERE (l.costCentavos > 0 OR p.source = 'grown') AND ${sold}${hours ? '' : ` GROUP BY ${day}`}`,
        between,
      );
      return { ...(await totals(between)), points: periodSeries(sales, profits, period, today) };
    },

    listShopping() {
      return db.all<{
        id: string;
        productId: string;
        name: string;
        baseUnit: 'piece' | 'gram';
        packs: number;
        packQty: number;
        packCostCentavos: number;
        boughtQty: number;
        estimated: number;
      }>(
        `SELECT i.id, i.productId, p.name, p.baseUnit, i.packs, i.packQty, i.packCostCentavos, i.boughtQty,
           NOT EXISTS (SELECT 1 FROM restock_lines l JOIN restocks r ON r.id = l.restockId
             WHERE l.productId = i.productId AND l.packQty = i.packQty AND r.voidedAt IS NULL) AS estimated
         FROM shopping_items i JOIN products p ON p.id = i.productId
         WHERE i.deletedAt IS NULL AND p.deletedAt IS NULL ORDER BY i.seq`,
      );
    },

    /**
     * A new list for this much money. Partly bought items stay on it, and so
     * does anything bought on the trip not yet saved, with its money spent.
     */
    async suggestShopping(
      budgetCentavos: number,
      trip: { productIds: string[]; spentCentavos: number } = { productIds: [], spentCentavos: 0 },
    ): Promise<{ items: number; noCost: number }> {
      const all = await outlook();
      const listed = await db.all<{ id: string; productId: string; packs: number; packQty: number; packCostCentavos: number; boughtQty: number }>(
        `SELECT id, productId, packs, packQty, packCostCentavos, boughtQty FROM shopping_items
         WHERE deletedAt IS NULL AND boughtQty < packs * packQty`,
      );
      const onTrip = new Set(trip.productIds);
      const kept = listed.filter((item) => item.boughtQty > 0 || onTrip.has(item.productId));
      const set = kept
        .filter((item) => !onTrip.has(item.productId))
        .reduce((sum, item) => sum + shareOf(stillNeeded(item), item.packQty, item.packCostCentavos), trip.spentCentavos);
      const list = suggestList(
        all.flatMap((p) =>
          p.pack && !p.source && p.tracking !== 'check' && !onTrip.has(p.id) && !kept.some((item) => item.productId === p.id)
            ? [{ productId: p.id, stock: p.stock, avgPerDay: p.avgPerDay, lowStockQty: p.lowStockQty, profitPerUnit: p.profitPerUnit, ...p.pack }]
            : [],
        ),
        Math.max(0, budgetCentavos - set),
      );
      await write(async (tx) => {
        const keep = kept.map((item) => item.id);
        await tx.run(
          `UPDATE shopping_items SET deletedAt = ?, updatedAt = ? WHERE deletedAt IS NULL
           AND id NOT IN (${keep.map(() => '?').join(', ') || "''"})`,
          [now(), now(), ...keep],
        );
        for (const { productId, packs, packQty, packCostCentavos } of list) {
          await insert(tx, 'shopping_items', { productId, packs, packQty, packCostCentavos, boughtQty: 0 });
        }
      });
      return { items: list.length + kept.length, noCost: all.filter((p) => !p.pack && !p.source).length };
    },

    /** Zero packs takes the item off the list. */
    setShoppingPacks(itemId: string, packs: number): Promise<void> {
      return write(async (tx) => {
        const time = now();
        if (packs <= 0) await tx.run('UPDATE shopping_items SET deletedAt = ?, updatedAt = ? WHERE id = ?', [time, time, itemId]);
        else {
          assertWhole(packs, 'packs');
          await tx.run('UPDATE shopping_items SET packs = ?, updatedAt = ? WHERE id = ?', [packs, time, itemId]);
        }
      });
    },

    getSetting: (key: string) => setting(db, key),

    /** Sharing records with the other phones of the shop. */
    shop: {
      id: () => storeId,

      /** The key this phone uses to reach the shop, or nothing if it is not connected. */
      key: () => setting(db, SHOP_KEY),
      setKey: (plain: string) => write((tx) => putSetting(tx, SHOP_KEY, plain)),

      /** True when this phone has no shop records, so it can join another phone's shop. */
      isEmpty: () => db.transaction((tx) => isEmpty(tx)),

      /** Connects to the shop of this key. Starts sharing from the beginning, which is safe to repeat. */
      connect: (plain: string) =>
        write(async (tx) => {
          await putSetting(tx, SHOP_KEY, plain);
          await putSetting(tx, SYNC_PULLED, '0');
          await setState(tx, 'pushed', 0);
        }),

      /** Stops sharing. The records stay on this phone. */
      disconnect: () =>
        write(async (tx) => {
          await putSetting(tx, SHOP_KEY, '');
          await putSetting(tx, SYNC_PULLED, '0');
        }),

      /** Another phone's shop key: only a phone with no records of its own can join. */
      joinShop(shopId: string): Promise<void> {
        return write(async (tx) => {
          if (shopId === storeId) return;
          if (!(await isEmpty(tx))) throw new Error('This phone already has its own shop records. Erase them or restore first.');
          await tx.run(`UPDATE settings SET value = ? WHERE key = 'storeId'`, [shopId]);
          storeId = shopId;
        });
      },

      /** The next rows to send. Mark them sent with `sent` once they arrived. */
      next: (limit?: number) => collect(db, { storeId, deviceId }, limit),
      sent: (upTo: number) => db.transaction((tx) => setState(tx, 'pushed', upTo)),
      pushedUpTo: () => pushedUpTo(db),
      upToDate: () => upToDate(db),

      /** This phone's own id, which marks the batches it sends. */
      deviceId: () => deviceId,

      /**
       * Adds what another phone sent. Safe to repeat. A phone with no records of
       * its own, told to `adopt`, takes on the shop of what it receives.
       */
      async receive(changes: Changes, adopt = false) {
        const before = storeId;
        try {
          return await write(async (tx) => {
            if (adopt && changes?.storeId && changes.storeId !== storeId && (await isEmpty(tx))) {
              await tx.run(`UPDATE settings SET value = ? WHERE key = 'storeId'`, [changes.storeId]);
              storeId = changes.storeId;
            }
            const result = await apply(tx, changes, storeId);
            running.clear();
            return result;
          });
        } catch (error) {
          storeId = before;
          throw error;
        }
      },
    },

    setSetting(key: string, value: string): Promise<void> {
      return write((tx) => putSetting(tx, key, value));
    },

    /** Everything, read in one transaction so the parts agree with each other. */
    exportData(demo: boolean): Promise<Backup> {
      return write(async (tx) => {
        const tables: Backup['tables'] = {};
        for (const name of TABLE_NAMES) tables[name] = await tx.all(`SELECT * FROM ${name} ORDER BY seq, id`);
        return { app: 'tindatrack', format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, createdAt: now(), demo, tables };
      });
    },

    /** Replaces everything with a checked backup (see parseBackup). */
    async restore(backup: Backup): Promise<void> {
      let again = false;
      const ownDevice = deviceId;
      await write(async (tx) => {
        // Someone erased here stays erased, even if the backup is older.
        const erased = await tx.all<{ id: string }>('SELECT id FROM suki WHERE name = ?', [ERASED_NAME]);
        for (const name of TABLE_NAMES) {
          // Only real column names may reach the SQL.
          const columns = (await tx.all<{ name: string }>(`PRAGMA table_info(${name})`)).map((c) => c.name);
          await tx.run(`DELETE FROM ${name}`);
          for (const row of backup.tables[name]) {
            const used = Object.keys(row);
            if (used.some((column) => !columns.includes(column))) throw new Error('The backup file is damaged');
            await tx.run(
              `INSERT INTO ${name} (${used.join(', ')}) VALUES (${used.map(() => '?').join(', ')})`,
              used.map((column) => row[column]),
            );
          }
        }
        // The data comes back, but this stays this phone: two phones never share an id.
        if (ownDevice) await tx.run(`UPDATE settings SET value = ? WHERE key = 'deviceId'`, [ownDevice]);
        for (const { id } of erased) {
          const [back] = await tx.all('SELECT 1 FROM suki WHERE id = ?', [id]);
          if (!back) continue;
          // An old backup may hold a debt that was settled later: keep that one
          // in the list, without the name, so the money is not lost track of.
          const entries = await utangOf(tx, id);
          await scrubSuki(tx, id, owedBy(entries) === 0 && heldFor(entries) === 0);
          again = true;
        }
      });
      storeId = (await setting(db, 'storeId'))!;
      deviceId = (await setting(db, 'deviceId'))!;
      running.clear();
      if (again) {
        await write((tx) => putSetting(tx, CLEANUP, 'yes'));
        await cleanUp();
      }
    },

    movementsOf: (productId: string) => movementsOf(db, productId),
    utangOf: (sukiId: string) => utangOf(db, sukiId),

    addProduct(product: NewProduct): Promise<string> {
      return write(async (tx) => {
        const { units, opening, cost, pricing, ...fields } = product;
        await assertBarcodesFree(tx, units);
        const productId = await insert(tx, 'products', fields);
        for (const unit of units) await saveUnit(tx, productId, { ...unit, id: undefined });
        await savePricing(tx, productId, fields.baseUnit, pricing);
        if (opening) {
          assertWhole(opening.qty, 'qty');
          await insert(tx, 'stock_movements', {
            productId,
            type: 'count',
            qty: opening.qty,
            countedQty: opening.qty,
            paidCentavos: opening.paidCentavos,
            at: opening.at ?? now(),
            reason: 'Starting stock',
          });
        } else if (cost) await addCost(tx, productId, cost);
        return productId;
      });
    },

    /** One product with its sizes, barcodes and what the stock cost. */
    async getProduct(productId: string) {
      const [product] = await db.all<{
        name: string;
        category: string;
        baseUnit: 'piece' | 'gram';
        lowStockQty: number;
        source: 'grown' | 'made' | null;
        priceGroupId: string | null;
        tracking: 'check' | null;
        mark: Mark | null;
      }>(
        `SELECT p.name, p.category, p.baseUnit, p.lowStockQty, p.source, p.priceGroupId, p.tracking, ${MARK_OF} AS mark
         FROM products p WHERE p.id = ? AND p.deletedAt IS NULL`,
        [productId],
      );
      if (!product) throw new Error('This product no longer exists');
      const [group] = await db.all<{ id: string; name: string; deals: string }>(
        'SELECT id, name, deals FROM price_groups WHERE id = ? AND deletedAt IS NULL',
        [product.priceGroupId],
      );
      const units = await db.all<{
        id: string;
        label: string;
        baseQty: number;
        priceCentavos: number | null;
        isSale: number;
        isPurchase: number;
        quickButton: number;
        separate: number;
        costCentavos: number | null;
        anyAmount: number;
      }>('SELECT * FROM product_units WHERE productId = ? AND deletedAt IS NULL ORDER BY seq', [productId]);
      const codes = await db.all<{ unitId: string; barcode: string }>(
        'SELECT unitId, barcode FROM product_barcodes WHERE productId = ? AND deletedAt IS NULL ORDER BY seq',
        [productId],
      );
      const history = await movementsOf(db, productId);
      return {
        ...product,
        group: group ? { id: group.id, name: group.name, deals: readDeals(group.deals) } : null,
        units: units.map((unit) => ({
          ...unit,
          barcodes: codes.filter((code) => code.unitId === unit.id).map((code) => code.barcode),
        })),
        inventory: inventoryOf(history),
        hasHistory: history.length > 0,
      };
    },

    /** Changes the details and sizes. Stock changes only through its own entries. */
    updateProduct(productId: string, product: NewProduct): Promise<void> {
      return write(async (tx) => {
        const { name, category, baseUnit, lowStockQty, units, source } = product;
        const [before] = await tx.all<{ baseUnit: string }>('SELECT baseUnit FROM products WHERE id = ? AND deletedAt IS NULL', [
          productId,
        ]);
        if (!before) throw new Error('This product no longer exists');
        // Pieces and grams must never be added into one stock total.
        if (before.baseUnit !== baseUnit && (await movementsOf(tx, productId)).length > 0) {
          throw new Error('Piece/kilo cannot be changed once the product has stock history');
        }
        await assertBarcodesFree(tx, units, productId);
        const time = now();
        await tx.run(
          'UPDATE products SET name = ?, category = ?, baseUnit = ?, lowStockQty = ?, source = ?, updatedAt = ? WHERE id = ?',
          [name, category, baseUnit, lowStockQty, source ?? null, time, productId],
        );
        await removeBarcodes(tx, productId);
        const kept = units.map((unit) => unit.id);
        const saved = await tx.all<{ id: string }>(
          'SELECT id FROM product_units WHERE productId = ? AND deletedAt IS NULL',
          [productId],
        );
        for (const { id } of saved.filter((unit) => !kept.includes(unit.id))) {
          await tx.run('UPDATE product_units SET deletedAt = ?, updatedAt = ? WHERE id = ?', [time, time, id]);
        }
        for (const unit of units) {
          if (unit.id && !saved.some((old) => old.id === unit.id)) throw new Error('This size no longer exists');
          await saveUnit(tx, productId, unit);
        }
        if (product.tracking !== undefined) {
          await tx.run('UPDATE products SET tracking = ? WHERE id = ?', [product.tracking, productId]);
        }
        await savePricing(tx, productId, baseUnit, product.pricing);
        // A product already in a group keeps the group's price for one piece.
        if (product.pricing === undefined) {
          const [group] = await tx.all<{ id: string; deals: string }>(
            `SELECT g.id, g.deals FROM price_groups g JOIN products p ON p.priceGroupId = g.id
             WHERE p.id = ? AND g.deletedAt IS NULL`,
            [productId],
          );
          const single = group && readDeals(group.deals).find(([count]) => count === 1);
          if (single) await priceMembers(tx, group.id, single[1]);
        }
        // Only fills a gap: a known cost comes from the stock history.
        if (product.cost && !inventoryOf(await movementsOf(tx, productId)).costKnown) {
          await addCost(tx, productId, product.cost);
        }
      });
    },

    /** Hides the product and frees its barcodes. Past sales stay. */
    removeProduct(productId: string): Promise<void> {
      return write(async (tx) => {
        await removeBarcodes(tx, productId);
        await tx.run('UPDATE products SET deletedAt = ?, updatedAt = ? WHERE id = ?', [now(), now(), productId]);
      });
    },

    async findByBarcode(barcode: string) {
      const [row] = await db.all<{ productId: string; unitId: string }>(
        `SELECT productId, unitId FROM product_barcodes WHERE storeId = ? AND barcode = ? AND deletedAt IS NULL
         ORDER BY createdAt, id LIMIT 1`,
        [storeId, normalizeBarcode(barcode)],
      );
      return row;
    },

    /**
     * Products with stock on hand (reversal rows cancel out in the sum) and the
     * price of the first size that is sold.
     */
    async listProducts() {
      const ways = await db.all<{ productId: string; label: string; priceCentavos: number }>(
        `SELECT productId, label, priceCentavos FROM product_units
         WHERE separate = 1 AND priceCentavos IS NOT NULL AND deletedAt IS NULL ORDER BY seq`,
      );
      const mainUnit = `FROM product_units u WHERE u.productId = p.id AND u.isSale = 1 AND u.separate = 0 AND u.deletedAt IS NULL
        ORDER BY u.seq LIMIT 1`;
      const products = await db.all<{
        id: string;
        name: string;
        category: string;
        baseUnit: 'piece' | 'gram';
        source: 'grown' | 'made' | null;
        stock: number;
        priceCentavos: number | null;
        unitLabel: string | null;
        hasCost: number;
        deals: string | null;
        tracking: 'check' | null;
        mark: Mark | null;
      }>(
        `SELECT p.id, p.name, p.category, p.baseUnit, p.source, p.tracking, ${MARK_OF} AS mark,
           (SELECT COALESCE(SUM(m.qty), 0) FROM stock_movements m WHERE m.productId = p.id AND m.deletedAt IS NULL) AS stock,
           (SELECT u.priceCentavos ${mainUnit}) AS priceCentavos,
           (SELECT u.label ${mainUnit}) AS unitLabel,
           (SELECT g.deals FROM price_groups g WHERE g.id = p.priceGroupId AND g.deletedAt IS NULL) AS deals,
           (p.source = 'grown' OR EXISTS (SELECT 1 FROM stock_movements c WHERE c.productId = p.id AND c.paidCentavos IS NOT NULL
             AND c.reversesId IS NULL AND c.deletedAt IS NULL
             AND NOT EXISTS (SELECT 1 FROM stock_movements r WHERE r.reversesId = c.id))) IS TRUE AS hasCost
         FROM products p WHERE p.deletedAt IS NULL ORDER BY p.name`,
      );
      /** The other ways each product is sold, with the price of 1. */
      return products.map((product) => ({ ...product, ways: ways.filter((way) => way.productId === product.id) }));
    },

    /** The named price groups, to choose from, with how many products each has. */
    async listPriceGroups() {
      const rows = await db.all<{ id: string; name: string; deals: string; products: number }>(
        `SELECT g.id, g.name, g.deals,
           (SELECT COUNT(*) FROM products p WHERE p.priceGroupId = g.id AND p.deletedAt IS NULL) AS products
         FROM price_groups g WHERE g.deletedAt IS NULL AND g.name <> '' ORDER BY g.name, g.createdAt, g.id`,
      );
      return rows.filter((group) => group.products > 0).map((group) => ({ ...group, deals: readDeals(group.deals) }));
    },

    /** Every size that can be sold, for the Benta screen. */
    async listSellUnits() {
      const rows = await db.all<{
        productId: string;
        name: string;
        category: string;
        baseUnit: 'piece' | 'gram';
        unitId: string;
        label: string;
        baseQty: number;
        priceCentavos: number;
        quickButton: number;
        groupId: string | null;
        groupName: string | null;
        deals: string | null;
        separate: number;
        anyAmount: number;
      }>(
        `SELECT p.id AS productId, p.name, p.category, p.baseUnit, u.id AS unitId, u.label, u.baseQty, u.priceCentavos, u.quickButton,
           u.separate, u.anyAmount, g.id AS groupId, g.name AS groupName, g.deals
         FROM product_units u JOIN products p ON p.id = u.productId
         LEFT JOIN price_groups g ON g.id = p.priceGroupId AND g.deletedAt IS NULL
         WHERE p.deletedAt IS NULL AND u.deletedAt IS NULL AND u.isSale = 1 AND u.priceCentavos IS NOT NULL
         ORDER BY p.name, u.seq`,
      );
      // Only one single piece of each product is priced by its group; a pack keeps its own price.
      const done = new Set<string>();
      return rows.map(({ groupId, groupName, deals, separate, anyAmount, ...unit }): SellRow => {
        if (separate) return { ...unit, baseQty: ONE, way: unit.label, anyAmount: !!anyAmount };
        if (!groupId || unit.baseUnit !== 'piece' || unit.baseQty !== 1 || done.has(unit.productId)) return unit;
        done.add(unit.productId);
        const list = readDeals(deals);
        const single = list.find(([count]) => count === 1);
        if (!single) return unit;
        return { ...unit, priceCentavos: single[1], pool: { id: groupId, name: groupName ?? '', deals: list } };
      });
    },

    recordRestock({ place, lines, at = now(), clearSetting, cleared = [] }: NewRestock): Promise<string> {
      return write(async (tx) => {
        if (lines.length === 0 && cleared.length === 0) throw new Error('No items');
        const restockId = lines.length ? await insert(tx, 'restocks', { at, place }) : '';
        for (const productId of cleared) await insert(tx, 'stock_marks', { productId, state: 'ok', at });
        for (const line of lines) {
          assertWhole(line.count, 'count');
          assertWhole(line.packCostCentavos, 'packCostCentavos');
          const qty = line.count * line.packQty;
          const paidCentavos = line.paidCentavos ?? line.count * line.packCostCentavos;
          assertWhole(paidCentavos, 'paidCentavos');
          const [live] = await tx.all<{ tracking: string | null }>(
            'SELECT tracking FROM products WHERE id = ? AND deletedAt IS NULL',
            [line.productId],
          );
          if (!live) throw new Error('A product in this restock was removed');
          const checked = live.tracking === 'check';
          if (checked) await insert(tx, 'stock_marks', { productId: line.productId, state: 'ok', at });
          await insert(tx, 'restock_lines', { ...line, restockId, paidCentavos });
          running.delete(line.productId);
          await insert(tx, 'stock_movements', {
            productId: line.productId,
            type: 'restock',
            qty,
            paidCentavos,
            at,
            restockId,
            why: checked ? 'latest' : undefined,
          });
          await tx.run(
            'UPDATE shopping_items SET boughtQty = boughtQty + ?, updatedAt = ? WHERE productId = ? AND deletedAt IS NULL',
            [qty, now(), line.productId],
          );
        }
        if (clearSetting) await tx.run(`UPDATE settings SET value = '{}', updatedAt = ? WHERE key = ?`, [now(), clearSetting]);
        return restockId;
      });
    },

    /** The price per pack paid last time for this pack size, or undefined. */
    async lastPackCost(productId: string, packQty: number): Promise<number | undefined> {
      const [row] = await db.all<{ packCostCentavos: number }>(
        `SELECT l.packCostCentavos FROM restock_lines l JOIN restocks r ON r.id = l.restockId
         WHERE l.productId = ? AND l.packQty = ? AND r.voidedAt IS NULL AND r.deletedAt IS NULL
         ORDER BY r.at DESC, r.seq DESC LIMIT 1`,
        [productId, packQty],
      );
      return row?.packCostCentavos;
    },

    /** A new pack size that is bought, not sold. Returns its id. */
    addPackSize(productId: string, label: string, baseQty: number): Promise<string> {
      return write(async (tx) => {
        assertWhole(baseQty, 'baseQty');
        const name = label.trim();
        if (!name) throw new Error('Enter a name for the pack');
        if (baseQty <= 0) throw new Error('Enter the amount in the pack');
        const [live] = await tx.all('SELECT 1 FROM products WHERE id = ? AND deletedAt IS NULL', [productId]);
        if (!live) throw new Error('This product no longer exists');
        const [same] = await tx.all(
          'SELECT 1 FROM product_units WHERE productId = ? AND deletedAt IS NULL AND lower(label) = lower(?)',
          [productId, name],
        );
        if (same) throw new Error(`There is already a size called "${name}"`);
        return insert(tx, 'product_units', { productId, label: name, baseQty, isSale: false, isPurchase: true, quickButton: false });
      });
    },

    /** Changes the selling price of one size. */
    setUnitPrice(unitId: string, priceCentavos: number): Promise<void> {
      return write(async (tx) => {
        assertWhole(priceCentavos, 'priceCentavos');
        if (priceCentavos <= 0) throw new Error('The price must be more than zero');
        await tx.run('UPDATE product_units SET priceCentavos = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL', [
          priceCentavos,
          now(),
          unitId,
        ]);
        // The price of one piece of a grouped product is the group's price for one.
        const [grouped] = await tx.all<{ productId: string; id: string; deals: string }>(
          `SELECT p.id AS productId, g.id, g.deals FROM product_units u
           JOIN products p ON p.id = u.productId JOIN price_groups g ON g.id = p.priceGroupId
           WHERE u.id = ? AND u.baseQty = 1 AND g.deletedAt IS NULL`,
          [unitId],
        );
        if (grouped && (await singleUnit(tx, grouped.productId))?.id === unitId) {
          const deals = readDeals(grouped.deals).map((deal) => (deal[0] === 1 ? [1, priceCentavos] : deal));
          await tx.run('UPDATE price_groups SET deals = ?, updatedAt = ? WHERE id = ?', [JSON.stringify(deals), now(), grouped.id]);
          await priceMembers(tx, grouped.id, priceCentavos);
        }
      });
    },

    /** The latest restocks with their items, newest first. */
    recentRestocks() {
      return db.all<{
        id: string;
        at: number;
        place: string;
        paidCentavos: number;
        voidedAt: number | null;
        voidReason: string | null;
        items: string;
      }>(
        `SELECT r.id, r.at, r.place, r.voidedAt, r.voidReason,
           (SELECT COALESCE(SUM(l.paidCentavos), 0) FROM restock_lines l WHERE l.restockId = r.id) AS paidCentavos,
           (SELECT group_concat(l.count || ' × ' || p.name || ' (' || l.label || ')', ', ')
            FROM restock_lines l JOIN products p ON p.id = l.productId WHERE l.restockId = r.id) AS items
         FROM restocks r WHERE r.deletedAt IS NULL ORDER BY r.at DESC, r.seq DESC LIMIT 30`,
      );
    },

    /** Takes the stock back out with reversing entries, keeping the history. */
    voidRestock(restockId: string, reason: string): Promise<void> {
      return write(async (tx) => {
        const [restock] = await tx.all<{ voidedAt: number | null; createdAt: number }>(
          'SELECT voidedAt, createdAt FROM restocks WHERE id = ?',
          [restockId],
        );
        if (!restock || restock.voidedAt !== null) throw new Error('That restock does not exist or was already undone');
        if (!reason.trim()) throw new Error('A reason is needed');
        const time = now();
        running.clear();
        const added = await tx.all<object>(
          'SELECT * FROM stock_movements WHERE restockId = ? AND reversesId IS NULL AND deletedAt IS NULL',
          [restockId],
        );
        for (const movement of added.map((row) => clean<Movement>(row))) {
          await insert(tx, 'stock_movements', reversalOf([movement], movement.id, '', time, reason));
          await tx.run(
            // A list made after this restock was never checked off by it.
            `UPDATE shopping_items SET boughtQty = MAX(0, boughtQty - ?), updatedAt = ?
             WHERE productId = ? AND createdAt <= ? AND deletedAt IS NULL`,
            [movement.qty, time, (movement as Movement & { productId: string }).productId, restock.createdAt],
          );
        }
        await tx.run('UPDATE restocks SET voidedAt = ?, voidReason = ?, updatedAt = ? WHERE id = ?', [
          time,
          reason.trim(),
          time,
          restockId,
        ]);
      });
    },

    /** Saves the difference between the count and what was expected. */
    recordCount(productId: string, countedQty: number, reason: string): Promise<string> {
      return write(async (tx) => {
        assertWhole(countedQty, 'countedQty');
        if (!reason.trim()) throw new Error('A reason is needed');
        running.delete(productId);
        const expected = (await movementsOf(tx, productId)).reduce((sum, m) => sum + m.qty, 0);
        return insert(tx, 'stock_movements', {
          productId,
          type: 'count',
          qty: countedQty - expected,
          countedQty,
          at: now(),
          reason: reason.trim(),
        });
      });
    },

    /** Selling is never blocked, even when stock shows zero. */
    recordSale({ payment, via, sukiId, userName, lines, at = now(), clearCart }: NewSale): Promise<string> {
      return write(async (tx) => {
        if (lines.length === 0) throw new Error('No items');
        if (payment === 'utang' && !sukiId) throw new Error('Choose a customer');
        const totalCentavos = lines.reduce((sum, line) => sum + line.totalCentavos, 0);
        const saleId = await insert(tx, 'sales', { at, payment, via: payment === 'cash' ? via : undefined, sukiId, totalCentavos, userName });
        for (const line of lines) {
          assertWhole(line.baseQty, 'baseQty');
          assertWhole(line.totalCentavos, 'totalCentavos');
          const [live] = await tx.all('SELECT 1 FROM products WHERE id = ? AND deletedAt IS NULL', [line.productId]);
          if (!live) throw new Error('A product in this sale was removed');
          // Sold another way: its own cost, and nothing leaves the stock.
          if (line.way) {
            const [way] = await tx.all<{ costCentavos: number | null }>(
              'SELECT costCentavos FROM product_units WHERE productId = ? AND label = ? AND separate = 1 AND deletedAt IS NULL',
              [line.productId, line.way],
            );
            const cost = divideRounded((way?.costCentavos ?? 0) * line.baseQty, ONE);
            await insert(tx, 'sale_lines', { ...line, saleId, costCentavos: cost });
            continue;
          }
          // Updated after each line, so a repeated product is costed in turn.
          const known = await runningOf(tx, line.productId);
          const costCentavos = costOf(known.inventory, line.baseQty);
          await insert(tx, 'sale_lines', { ...line, saleId, costCentavos });
          await insert(tx, 'stock_movements', {
            productId: line.productId,
            type: 'sale',
            qty: -line.baseQty,
            at,
            saleId,
          });
          // A back-dated sale belongs earlier in the history: re-read next time.
          if (at < known.lastAt) running.delete(line.productId);
          else {
            const movement: Movement = { id: '', type: 'sale', qty: -line.baseQty, at };
            running.set(line.productId, { inventory: applyMovement(known.inventory, movement), lastAt: at });
          }
        }
        if (payment === 'utang') await addEntry(tx, sukiId!, 'charge', totalCentavos, { at, saleId });
        if (clearCart) {
          await tx.run(`UPDATE settings SET value = '[]', updatedAt = ? WHERE key = ?`, [now(), CART]);
        }
        return saleId;
      });
    },

    /** Returns the stock and removes the utang together, keeping the history. */
    voidSale(saleId: string, reason: string): Promise<void> {
      return write(async (tx) => {
        const [sale] = await tx.all<{ sukiId: string | null; voidedAt: number | null }>(
          'SELECT sukiId, voidedAt FROM sales WHERE id = ?',
          [saleId],
        );
        if (!sale || sale.voidedAt !== null) throw new Error('That sale does not exist or was already undone');
        if (!reason.trim()) throw new Error('A reason is needed');
        const time = now();
        running.clear();

        if (sale.sukiId) {
          const entries = await utangOf(tx, sale.sukiId);
          const charge = entries.find((e) => e.saleId === saleId && e.type === 'charge' && !e.reversesId);
          if (charge) {
            assertCanUndo(entries, charge.id);
            await insert(tx, 'utang_entries', reversalOf(entries, charge.id, '', time, reason));
          }
        }

        const sold = await tx.all<object>(
          'SELECT * FROM stock_movements WHERE saleId = ? AND reversesId IS NULL AND deletedAt IS NULL',
          [saleId],
        );
        for (const movement of sold.map((row) => clean<Movement>(row))) {
          await insert(tx, 'stock_movements', reversalOf([movement], movement.id, '', time, reason));
        }
        await tx.run('UPDATE sales SET voidedAt = ?, voidReason = ?, updatedAt = ? WHERE id = ?', [
          time,
          reason.trim(),
          time,
          saleId,
        ]);
      });
    },

    /** The latest sales with their items, newest first. */
    recentSales() {
      return db.all<{
        id: string;
        at: number;
        payment: 'cash' | 'utang';
        via: 'gcash' | null;
        totalCentavos: number;
        userName: string;
        voidedAt: number | null;
        voidReason: string | null;
        sukiName: string | null;
        items: string;
      }>(
        `SELECT s.id, s.at, s.payment, s.via, s.totalCentavos, s.userName, s.voidedAt, s.voidReason, k.name AS sukiName,
           (SELECT group_concat(l.count || ' × ' || p.name || ' (' || l.label || ')', ', ')
            FROM sale_lines l JOIN products p ON p.id = l.productId WHERE l.saleId = s.id) AS items
         FROM sales s LEFT JOIN suki k ON k.id = s.sukiId
         WHERE s.deletedAt IS NULL ORDER BY s.at DESC, s.seq DESC LIMIT 30`,
      );
    },

    /** Running low, out, or back to enough. */
    markStock(productId: string, state: Mark): Promise<void> {
      return write(async (tx) => {
        const [live] = await tx.all('SELECT 1 FROM products WHERE id = ? AND deletedAt IS NULL', [productId]);
        if (!live) throw new Error('This product no longer exists');
        await insert(tx, 'stock_marks', { productId, state, at: now() });
      });
    },

    /** The family used some: it leaves the stock, and is neither a sale nor demand. */
    takeHome(productId: string, qty: number): Promise<void> {
      return write(async (tx) => {
        assertWhole(qty, 'qty');
        if (qty <= 0) throw new Error('Enter how many you took');
        running.delete(productId);
        await insert(tx, 'stock_movements', { productId, type: 'household', qty: -qty, at: now() });
      });
    },

    saleLines(saleId: string) {
      return db.all<{
        productId: string;
        name: string;
        label: string;
        count: number;
        baseQty: number;
        totalCentavos: number;
        way: string | null;
      }>(
        `SELECT l.productId, p.name, l.label, l.count, l.baseQty, l.totalCentavos, l.way
         FROM sale_lines l JOIN products p ON p.id = l.productId WHERE l.saleId = ? ORDER BY l.seq`,
        [saleId],
      );
    },

    /** Customers by name, with what each still owes (reversal rows cancel out). */
    listSuki() {
      return db.all<{ id: string; name: string; owedCentavos: number }>(
        `SELECT k.id, k.name,
           COALESCE(SUM(CASE e.type WHEN 'charge' THEN e.amountCentavos WHEN 'payment' THEN -e.amountCentavos ELSE 0 END), 0)
             AS owedCentavos
         FROM suki k LEFT JOIN utang_entries e ON e.sukiId = k.id AND e.deletedAt IS NULL
         WHERE k.deletedAt IS NULL GROUP BY k.id ORDER BY k.name COLLATE NOCASE`,
      );
    },

    /** Every customer with both balances and how old the unpaid utang is. */
    async listBalances() {
      const everyone = await db.all<{ id: string; name: string; deletedAt: number | null }>('SELECT id, name, deletedAt FROM suki');
      const rows = await db.all<{ sukiId: string }>('SELECT * FROM utang_entries WHERE deletedAt IS NULL ORDER BY at, seq');
      const bySuki = new Map<string, UtangEntry[]>();
      for (const row of rows) {
        const list = bySuki.get(row.sukiId) ?? [];
        list.push(clean<UtangEntry>(row));
        bySuki.set(row.sukiId, list);
      }
      return everyone
        .map(({ id, name }, index) => {
          const entries = bySuki.get(id) ?? [];
          return { id, name, owedCentavos: owedBy(entries), leftCentavos: heldFor(entries), oldestAt: oldestUnpaidAt(entries), gone: everyone[index].deletedAt !== null };
        })
        // An erased customer is hidden, unless another phone added utang to them after the erase.
        .filter((person) => !person.gone || person.owedCentavos !== 0 || person.leftCentavos !== 0)
        .map(({ gone, ...person }) => {
          void gone;
          return person;
        });
    },

    /**
     * One customer's entries, newest first. Undone ones say why instead of
     * showing twice. A charge also says how much of it is still unpaid.
     */
    async sukiHistory(sukiId: string) {
      const left = unpaidByCharge(await utangOf(db, sukiId));
      const rows = await db.all<{
        id: string;
        type: UtangType;
        amountCentavos: number;
        at: number;
        saleId: string | null;
        note: string | null;
        via: 'gcash' | 'lent' | null;
        forDay: string | null;
        undoneReason: string | null;
        items: string | null;
      }>(
        `SELECT e.id, e.type, e.amountCentavos, e.at, e.saleId, e.note, e.via, e.forDay,
           (SELECT r.reason FROM utang_entries r WHERE r.reversesId = e.id AND r.deletedAt IS NULL) AS undoneReason,
           (SELECT group_concat(l.count || ' × ' || p.name || ' (' || l.label || ')', ', ')
            FROM sale_lines l JOIN products p ON p.id = l.productId WHERE l.saleId = e.saleId) AS items
         FROM utang_entries e WHERE e.sukiId = ? AND e.reversesId IS NULL AND e.deletedAt IS NULL
         ORDER BY e.at DESC, e.seq DESC`,
        [sukiId],
      );
      return rows.map((row) => ({ ...row, unpaidCentavos: left.get(row.id) ?? null }));
    },

    /** Utang from before the app: not a sale, and no stock changes. */
    addOldUtang(sukiId: string, amountCentavos: number, note?: string): Promise<void> {
      return write(async (tx) => {
        assertWhole(amountCentavos, 'amountCentavos');
        if (amountCentavos <= 0) throw new Error('Amount must be more than zero');
        await addEntry(tx, sukiId, 'charge', amountCentavos, { note });
      });
    },

    /** Cash handed to a customer, to be paid back. No extra, not a sale. */
    lendCash(sukiId: string, amountCentavos: number, note?: string): Promise<void> {
      return write(async (tx) => {
        assertWhole(amountCentavos, 'amountCentavos');
        if (amountCentavos <= 0) throw new Error('Amount must be more than zero');
        await addEntry(tx, sukiId, 'charge', amountCentavos, { note, via: 'lent' });
      });
    },

    /** A record only: the money itself moves in GCash and in the drawer. */
    recordService(kind: Service, amountCentavos: number, feeCentavos: number): Promise<string> {
      return write(async (tx) => {
        assertWhole(amountCentavos, 'amountCentavos');
        assertWhole(feeCentavos, 'feeCentavos');
        if (amountCentavos <= 0) throw new Error('Type the amount');
        if (feeCentavos < 0) throw new Error('The fee cannot be below zero');
        return insert(tx, 'services', { kind, amountCentavos, feeCentavos, at: now() });
      });
    },

    recentServices() {
      return db.all<{ id: string; kind: Service; amountCentavos: number; feeCentavos: number; at: number; voidReason: string | null }>(
        `SELECT id, kind, amountCentavos, feeCentavos, at, voidReason FROM services
         WHERE deletedAt IS NULL ORDER BY at DESC, seq DESC LIMIT 20`,
      );
    },

    voidService(id: string, reason: string): Promise<void> {
      return write(async (tx) => {
        if (!reason.trim()) throw new Error('A reason is needed');
        const [row] = await tx.all<{ voidedAt: number | null }>('SELECT voidedAt FROM services WHERE id = ?', [id]);
        if (!row || row.voidedAt !== null) throw new Error('That does not exist or was already undone');
        await tx.run('UPDATE services SET voidedAt = ?, voidReason = ?, updatedAt = ? WHERE id = ?', [now(), reason.trim(), now(), id]);
      });
    },

    /** Picked from the garden: stock goes up and nothing was paid. */
    addHarvest(productId: string, qty: number): Promise<void> {
      return write(async (tx) => {
        assertWhole(qty, 'qty');
        if (qty <= 0) throw new Error('Type how many');
        running.delete(productId);
        await insert(tx, 'stock_movements', { productId, type: 'count', qty, at: now(), why: 'harvest', batchId: newId() });
      });
    },

    /**
     * Uses up one product to make another, such as water into ice. The new
     * stock costs what was used.
     */
    makeProduct({ productId, fromId, usedQty, madeQty }: { productId: string; fromId: string; usedQty: number; madeQty: number }): Promise<void> {
      return write(async (tx) => {
        assertWhole(usedQty, 'usedQty');
        assertWhole(madeQty, 'madeQty');
        if (usedQty <= 0 || madeQty <= 0) throw new Error('Type how many');
        if (productId === fromId) throw new Error('Choose what it is made from');
        const both = await tx.all('SELECT 1 FROM products WHERE id IN (?, ?) AND deletedAt IS NULL', [productId, fromId]);
        if (both.length !== 2) throw new Error('This product no longer exists');
        running.clear();
        const { inventory } = await runningOf(tx, fromId);
        const paidCentavos = inventory.costKnown ? costOf(inventory, usedQty) : undefined;
        const at = now();
        const batchId = newId();
        await insert(tx, 'stock_movements', { productId: fromId, type: 'household', qty: -usedQty, at, why: 'used', batchId });
        await insert(tx, 'stock_movements', { productId, type: 'count', qty: madeQty, paidCentavos, at, why: 'made', batchId });
        await tx.run('UPDATE products SET madeFrom = ?, updatedAt = ? WHERE id = ?', [fromId, at, productId]);
        running.clear();
      });
    },

    /** The latest harvest or making of a product that was not undone. */
    async lastBatch(productId: string) {
      const [row] = await db.all<{ batchId: string; qty: number; usedQty: number | null; at: number }>(
        `SELECT m.batchId, m.qty, m.at,
           (SELECT -u.qty FROM stock_movements u WHERE u.batchId = m.batchId AND u.why = 'used' AND u.reversesId IS NULL) AS usedQty
         FROM stock_movements m
         WHERE m.productId = ? AND m.why IN ('harvest', 'made') AND m.reversesId IS NULL AND m.deletedAt IS NULL
           AND NOT EXISTS (SELECT 1 FROM stock_movements r WHERE r.reversesId = m.id)
         ORDER BY m.at DESC, m.seq DESC LIMIT 1`,
        [productId],
      );
      return row;
    },

    /** Takes back both sides of a harvest or making. */
    undoBatch(batchId: string, reason: string): Promise<void> {
      return write(async (tx) => {
        const rows = await tx.all<object>(
          'SELECT * FROM stock_movements WHERE batchId = ? AND reversesId IS NULL AND deletedAt IS NULL',
          [batchId],
        );
        if (!rows.length) throw new Error('That does not exist');
        const time = now();
        running.clear();
        for (const movement of rows.map((row) => clean<Movement>(row))) {
          await insert(tx, 'stock_movements', reversalOf([movement], movement.id, '', time, reason));
        }
      });
    },

    /** Clears a debt that will not be collected. Not counted as money received. */
    markPaid(sukiId: string): Promise<void> {
      return write(async (tx) => {
        const owed = owedBy(await utangOf(tx, sukiId));
        if (owed <= 0) throw new Error('Nothing is owed');
        await addEntry(tx, sukiId, 'payment', owed, { note: WRITE_OFF_NOTE });
      });
    },

    /**
     * Removes the name and everything typed about a customer. The amounts stay,
     * so totals do not change. Cannot be undone.
     */
    async eraseSuki(sukiId: string): Promise<void> {
      await write(async (tx) => {
        const entries = await utangOf(tx, sukiId);
        if (owedBy(entries) !== 0) throw new Error('They still owe money. Pay or mark it as paid first.');
        if (heldFor(entries) !== 0) throw new Error('You are still keeping their money. Give it back first.');
        await scrubSuki(tx, sukiId, true);
        await putSetting(tx, CLEANUP, 'yes');
      });
      await cleanUp();
    },

    renameSuki(sukiId: string, name: string): Promise<void> {
      return write(async (tx) => {
        if (!name.trim()) throw new Error('A name is needed');
        await tx.run('UPDATE suki SET name = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL', [name.trim(), now(), sukiId]);
      });
    },

    addSuki(name: string): Promise<string> {
      if (!name.trim()) throw new Error('A name is needed');
      return write((tx) => insert(tx, 'suki', { name: name.trim() }));
    },

    /** Money handed over for utang. Any extra becomes left money. */
    payUtang(sukiId: string, amountCentavos: number, via?: 'gcash'): Promise<void> {
      return write(async (tx) => {
        const split = splitPayment(await utangOf(tx, sukiId), amountCentavos);
        const at = now();
        const paid = split.paymentCentavos > 0;
        const pairId = paid && split.depositCentavos > 0 ? newId() : undefined;
        if (paid) await addEntry(tx, sukiId, 'payment', split.paymentCentavos, { at, via, pairId });
        if (split.depositCentavos > 0) {
          await addEntry(tx, sukiId, 'deposit', split.depositCentavos, { at, via, pairId, note: paid ? EXTRA_NOTE : undefined });
        }
      });
    },

    /** Pays all that is unpaid from the utang of one day. */
    payUtangDay(sukiId: string, day: string, via?: 'gcash'): Promise<void> {
      return write(async (tx) => {
        const owed = unpaidOnDay(await utangOf(tx, sukiId), day);
        if (owed <= 0) throw new Error('Nothing is unpaid for that day');
        await addEntry(tx, sukiId, 'payment', owed, { via, forDay: day });
      });
    },

    leaveMoney(sukiId: string, amountCentavos: number, note?: string): Promise<void> {
      return write(async (tx) => {
        assertWhole(amountCentavos, 'amountCentavos');
        if (amountCentavos <= 0) throw new Error('Amount must be more than zero');
        await addEntry(tx, sukiId, 'deposit', amountCentavos, { note });
      });
    },

    takeMoney(sukiId: string, amountCentavos: number, note?: string): Promise<void> {
      return write(async (tx) => {
        assertCanWithdraw(await utangOf(tx, sukiId), amountCentavos);
        await addEntry(tx, sukiId, 'withdrawal', amountCentavos, { note });
      });
    },

    /** Only when the user chooses to: left money pays some utang. */
    useLeftMoneyForUtang(sukiId: string, amountCentavos: number): Promise<void> {
      return write(async (tx) => {
        const entries = await utangOf(tx, sukiId);
        assertCanWithdraw(entries, amountCentavos);
        if (splitPayment(entries, amountCentavos).depositCentavos > 0) throw new Error('More than the debt');
        const at = now();
        const pairId = newId();
        await addEntry(tx, sukiId, 'withdrawal', amountCentavos, { at, pairId, note: USED_NOTE });
        await addEntry(tx, sukiId, 'payment', amountCentavos, { at, pairId, note: FROM_LEFT_NOTE });
      });
    },

    /** For payments and left money. A sale's utang is undone with voidSale. */
    undoUtang(entryId: string, reason: string): Promise<void> {
      return write(async (tx) => {
        const [row] = await tx.all<{ sukiId: string; saleId: string | null; at: number; seq: number; note: string | null; pairId: string | null }>(
          'SELECT sukiId, saleId, at, seq, note, pairId FROM utang_entries WHERE id = ?',
          [entryId],
        );
        if (!row) throw new Error('That entry does not exist');
        if (row.saleId) throw new Error('Undo the sale itself');
        // The two rows of one action share a pair id. Older rows have none: they
        // were written one after the other.
        const twin = row.pairId
          ? await tx.all<{ id: string }>('SELECT id FROM utang_entries WHERE pairId = ? AND id <> ? AND reversesId IS NULL', [row.pairId, entryId])
          : [];
        const near = row.pairId
          ? []
          : await tx.all<{ id: string; seq: number; note: string | null }>(
              'SELECT id, seq, note FROM utang_entries WHERE sukiId = ? AND at = ? AND seq IN (?, ?) AND reversesId IS NULL',
              [row.sukiId, row.at, row.seq - 1, row.seq + 1],
            );
        const second = (note: string | null) => note === EXTRA_NOTE || note === FROM_LEFT_NOTE;
        const partner = twin[0] ?? near.find((other) =>
          other.seq > row.seq
            ? second(other.note) && (other.note === FROM_LEFT_NOTE) === (row.note === USED_NOTE)
            : second(row.note) && (row.note === FROM_LEFT_NOTE) === (other.note === USED_NOTE),
        );
        const ids = partner ? [entryId, partner.id] : [entryId];
        const entries = await utangOf(tx, row.sukiId);
        assertCanUndo(entries, ...ids);
        for (const id of ids) await insert(tx, 'utang_entries', reversalOf(entries, id, '', now(), reason));
      });
    },
  };
}

export type Store = Awaited<ReturnType<typeof openStore>>;
