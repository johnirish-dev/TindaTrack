/**
 * All reading and writing of store data. Screens call these functions and
 * never write SQL themselves.
 */
import { normalizeBarcode } from '../logic/barcode';
import { assertWhole } from '../logic/money';
import { applyMovement, costOf, inventoryOf, type Inventory, type Movement } from '../logic/stock';
import { reversalOf } from '../logic/undo';
import { assertCanUndo, assertCanWithdraw, splitPayment, type UtangEntry, type UtangType } from '../logic/utang';
import { BACKUP_FORMAT, type Backup } from './backup';
import { migrate, SCHEMA_VERSION, TABLE_NAMES } from './schema';
import type { Db, Sql, Value } from './types';

export type Options = { newId: () => string; now: () => number };

export type NewUnit = {
  label: string;
  baseQty: number;
  priceCentavos?: number;
  isSale?: boolean;
  isPurchase?: boolean;
  quickButton?: boolean;
  barcodes?: string[];
};

export type NewProduct = {
  name: string;
  category: string;
  baseUnit: 'piece' | 'gram';
  lowStockQty: number;
  units: NewUnit[];
  /** Stock already on the shelf, and what it cost if known. */
  opening?: { qty: number; paidCentavos?: number; at?: number };
};

export type NewSale = {
  payment: 'cash' | 'utang';
  sukiId?: string;
  userName: string;
  at?: number;
  lines: { productId: string; label: string; count: number; baseQty: number; totalCentavos: number }[];
};

export type NewRestock = {
  place: string;
  at?: number;
  lines: { productId: string; label: string; count: number; packQty: number; packCostCentavos: number }[];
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

  const addEntry = (tx: Sql, sukiId: string, type: UtangType, amountCentavos: number, extra: Row = {}) =>
    insert(tx, 'utang_entries', { at: now(), ...extra, sukiId, type, amountCentavos });

  return {
    getSetting: (key: string) => setting(db, key),

    setSetting(key: string, value: string): Promise<void> {
      return write(async (tx) => {
        if ((await setting(tx, key)) === undefined) await insert(tx, 'settings', { key, value });
        else await tx.run('UPDATE settings SET value = ?, updatedAt = ? WHERE key = ?', [value, now(), key]);
      });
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
      await write(async (tx) => {
        for (const name of TABLE_NAMES) {
          // Only real column names may reach the SQL.
          const columns = (await tx.all<{ name: string }>(`PRAGMA table_info(${name})`)).map((c) => c.name);
          await tx.run(`DELETE FROM ${name}`);
          for (const row of backup.tables[name]) {
            const used = Object.keys(row);
            if (used.some((column) => !columns.includes(column))) throw new Error('Sira ang backup file');
            await tx.run(
              `INSERT INTO ${name} (${used.join(', ')}) VALUES (${used.map(() => '?').join(', ')})`,
              used.map((column) => row[column]),
            );
          }
        }
      });
      storeId = (await setting(db, 'storeId'))!;
      deviceId = (await setting(db, 'deviceId'))!;
      running.clear();
    },

    movementsOf: (productId: string) => movementsOf(db, productId),
    utangOf: (sukiId: string) => utangOf(db, sukiId),

    addProduct(product: NewProduct): Promise<string> {
      return write(async (tx) => {
        const { units, opening, ...fields } = product;
        const productId = await insert(tx, 'products', fields);
        for (const { barcodes = [], ...unit } of units) {
          const unitId = await insert(tx, 'product_units', {
            isSale: true,
            isPurchase: false,
            quickButton: false,
            ...unit,
            productId,
          });
          for (const barcode of barcodes) {
            await insert(tx, 'product_barcodes', { productId, unitId, barcode: normalizeBarcode(barcode) });
          }
        }
        if (opening) {
          assertWhole(opening.qty, 'qty');
          await insert(tx, 'stock_movements', {
            productId,
            type: 'count',
            qty: opening.qty,
            countedQty: opening.qty,
            paidCentavos: opening.paidCentavos,
            at: opening.at ?? now(),
            reason: 'Panimulang stock',
          });
        }
        return productId;
      });
    },

    async findByBarcode(barcode: string) {
      const [row] = await db.all<{ productId: string; unitId: string }>(
        'SELECT productId, unitId FROM product_barcodes WHERE storeId = ? AND barcode = ? AND deletedAt IS NULL',
        [storeId, normalizeBarcode(barcode)],
      );
      return row;
    },

    /**
     * Products with stock on hand (reversal rows cancel out in the sum) and the
     * price of the first size that is sold.
     */
    listProducts() {
      const mainUnit = `FROM product_units u WHERE u.productId = p.id AND u.isSale = 1 AND u.deletedAt IS NULL
        ORDER BY u.seq LIMIT 1`;
      return db.all<{
        id: string;
        name: string;
        category: string;
        baseUnit: 'piece' | 'gram';
        stock: number;
        priceCentavos: number | null;
        unitLabel: string | null;
      }>(
        `SELECT p.id, p.name, p.category, p.baseUnit,
           (SELECT COALESCE(SUM(m.qty), 0) FROM stock_movements m WHERE m.productId = p.id AND m.deletedAt IS NULL) AS stock,
           (SELECT u.priceCentavos ${mainUnit}) AS priceCentavos,
           (SELECT u.label ${mainUnit}) AS unitLabel
         FROM products p WHERE p.deletedAt IS NULL ORDER BY p.name`,
      );
    },

    recordRestock({ place, lines, at = now() }: NewRestock): Promise<string> {
      return write(async (tx) => {
        const restockId = await insert(tx, 'restocks', { at, place });
        for (const line of lines) {
          assertWhole(line.count, 'count');
          assertWhole(line.packCostCentavos, 'packCostCentavos');
          const qty = line.count * line.packQty;
          const paidCentavos = line.count * line.packCostCentavos;
          await insert(tx, 'restock_lines', { ...line, restockId, paidCentavos });
          running.delete(line.productId);
          await insert(tx, 'stock_movements', {
            productId: line.productId,
            type: 'restock',
            qty,
            paidCentavos,
            at,
            restockId,
          });
          await tx.run(
            'UPDATE shopping_items SET boughtQty = boughtQty + ?, updatedAt = ? WHERE productId = ? AND deletedAt IS NULL',
            [qty, now(), line.productId],
          );
        }
        return restockId;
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
    recordSale({ payment, sukiId, userName, lines, at = now() }: NewSale): Promise<string> {
      return write(async (tx) => {
        if (lines.length === 0) throw new Error('Walang item');
        if (payment === 'utang' && !sukiId) throw new Error('Pumili ng suki');
        const totalCentavos = lines.reduce((sum, line) => sum + line.totalCentavos, 0);
        const saleId = await insert(tx, 'sales', { at, payment, sukiId, totalCentavos, userName });
        for (const line of lines) {
          assertWhole(line.baseQty, 'baseQty');
          assertWhole(line.totalCentavos, 'totalCentavos');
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

    addSuki(name: string): Promise<string> {
      if (!name.trim()) throw new Error('Kailangan ng pangalan');
      return write((tx) => insert(tx, 'suki', { name: name.trim() }));
    },

    /** Money handed over for utang. Any extra becomes left money. */
    payUtang(sukiId: string, amountCentavos: number): Promise<void> {
      return write(async (tx) => {
        const split = splitPayment(await utangOf(tx, sukiId), amountCentavos);
        if (split.paymentCentavos > 0) await addEntry(tx, sukiId, 'payment', split.paymentCentavos);
        if (split.depositCentavos > 0) await addEntry(tx, sukiId, 'deposit', split.depositCentavos);
      });
    },

    leaveMoney(sukiId: string, amountCentavos: number, note?: string): Promise<void> {
      return write(async (tx) => {
        assertWhole(amountCentavos, 'amountCentavos');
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
        if (splitPayment(entries, amountCentavos).depositCentavos > 0) throw new Error('Mas malaki sa utang');
        await addEntry(tx, sukiId, 'withdrawal', amountCentavos, { note: 'Pambayad ng utang' });
        await addEntry(tx, sukiId, 'payment', amountCentavos, { note: 'Mula sa iniwan na pera' });
      });
    },

    /** For payments and left money. A sale's utang is undone with voidSale. */
    undoUtang(entryId: string, reason: string): Promise<void> {
      return write(async (tx) => {
        const [row] = await tx.all<{ sukiId: string; saleId: string | null }>(
          'SELECT sukiId, saleId FROM utang_entries WHERE id = ?',
          [entryId],
        );
        if (!row) throw new Error('That entry does not exist');
        if (row.saleId) throw new Error('I-undo ang benta mismo');
        const entries = await utangOf(tx, row.sukiId);
        assertCanUndo(entries, entryId);
        await insert(tx, 'utang_entries', reversalOf(entries, entryId, '', now(), reason));
      });
    },
  };
}

export type Store = Awaited<ReturnType<typeof openStore>>;
