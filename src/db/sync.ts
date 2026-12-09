/**
 * Sharing records between phones of one shop. This file only moves rows; the
 * rules for which version wins are in `src/logic/merge.ts`.
 *
 * Every row has a unique id, so the same row can arrive twice or in any order
 * and the result is the same. Stock and utang are lists of entries that are
 * only ever added, so two phones selling at once simply add up.
 */
import { earlierUndo, ERASED, ERASED_NAME, mergeRow, type Row } from '../logic/merge';
import { SCHEMA_VERSION, SYNCED_TABLES } from './schema';
import type { Sql } from './types';

export const SYNC_FORMAT = 1;

/** A set of rows to hand to the other phones. */
export type Changes = {
  format: number;
  schemaVersion: number;
  storeId: string;
  deviceId: string;
  tables: Record<string, Row[]>;
};

const state = async (sql: Sql, key: string) =>
  Number((await sql.all<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [key]))[0]?.value ?? 0);

export const setState = (sql: Sql, key: string, value: number) =>
  sql.run('UPDATE sync_state SET value = ? WHERE key = ?', [String(value), key]);

/** How far the notes were already handed on. */
export const pushedUpTo = (sql: Sql) => state(sql, 'pushed');

/** True when nothing is waiting to go out. */
export async function upToDate(sql: Sql): Promise<boolean> {
  const [{ waiting }] = await sql.all<{ waiting: number }>('SELECT COUNT(*) AS waiting FROM sync_outbox WHERE n > ?', [
    await pushedUpTo(sql),
  ]);
  return waiting === 0;
}

/**
 * The next rows to hand on: every row that was added or changed since last
 * time, as it is now. `upTo` is what to mark as handed on once they arrived.
 */
export async function collect(sql: Sql, who: { storeId: string; deviceId: string }, limit = 400): Promise<{ changes: Changes; upTo: number; count: number }> {
  const after = await pushedUpTo(sql);
  const noted = await sql.all<{ tbl: string; rowId: string; n: number }>(
    `SELECT tbl, rowId, MAX(n) AS n FROM sync_outbox WHERE n > ? GROUP BY tbl, rowId ORDER BY n LIMIT ?`,
    [after, limit],
  );
  const tables: Changes['tables'] = Object.fromEntries(SYNCED_TABLES.map((name) => [name, [] as Row[]]));
  let count = 0;
  for (const { tbl, rowId } of noted) {
    if (!SYNCED_TABLES.includes(tbl)) continue;
    const [row] = await sql.all<Row>(`SELECT * FROM ${tbl} WHERE id = ?`, [rowId]);
    // A row replaced by a conflict rule is gone: nothing to hand on.
    if (!row) continue;
    delete row.seq;
    tables[tbl].push(row);
    count += 1;
  }
  return {
    changes: { format: SYNC_FORMAT, schemaVersion: SCHEMA_VERSION, ...who, tables },
    upTo: noted.length ? noted[noted.length - 1].n : after,
    count,
  };
}

const same = (a: Row, b: Row) => Object.keys(a).every((key) => a[key] === b[key]);

async function insertRow(tx: Sql, table: string, row: Row) {
  const columns = Object.keys(row);
  await tx.run(
    `INSERT INTO ${table} (${columns.join(', ')}, seq)
     VALUES (${columns.map(() => '?').join(', ')}, (SELECT COALESCE(MAX(seq), 0) + 1 FROM ${table}))`,
    columns.map((column) => row[column]),
  );
}

async function updateRow(tx: Sql, table: string, row: Row) {
  const columns = Object.keys(row).filter((column) => column !== 'id');
  await tx.run(`UPDATE ${table} SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`, [
    ...columns.map((column) => row[column]),
    row.id,
  ]);
}

/**
 * Adds another phone's rows to this one, in one step. A row we do not have is
 * added; one we have is merged by the rules; one that is the same changes nothing.
 * Nothing here is noted for sending on: every phone does the same.
 */
export async function apply(tx: Sql, changes: Changes, storeId: string): Promise<{ added: number; changed: number }> {
  if (changes?.format !== SYNC_FORMAT || typeof changes.tables !== 'object') throw new Error('This is not shop data from TindaTrack');
  if (changes.schemaVersion > SCHEMA_VERSION) throw new Error('This is from a newer TindaTrack. Update the app first.');
  if (changes.storeId !== storeId) throw new Error('This is from a different shop');

  await setState(tx, 'applying', 1);
  let added = 0;
  let changed = 0;
  for (const table of SYNCED_TABLES) {
    const rows = changes.tables[table] ?? [];
    if (!rows.length) continue;
    // Only real column names may reach the SQL.
    const columns = (await tx.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
    for (const sent of rows) {
      const row: Row = { ...sent };
      delete row.seq;
      if (typeof row.id !== 'string' || Object.keys(row).some((column) => !columns.includes(column))) {
        throw new Error('The shop data is damaged');
      }
      if (row.storeId !== storeId) throw new Error('This is from a different shop');
      const [mine] = await tx.all<Row>(`SELECT * FROM ${table} WHERE id = ?`, [row.id]);
      if (mine) {
        // A column the sender does not know stays as we have it.
        const merged = mergeRow(mine, { ...mine, ...row });
        if (!same(merged, mine)) {
          await updateRow(tx, table, merged);
          changed += 1;
        }
      } else if (await place(tx, table, row)) {
        added += 1;
      }
    }
  }
  await keepErasedErased(tx);
  await setState(tx, 'applying', 0);
  return { added, changed };
}

/** Adds a new row, first settling any place it fights over with another. Says if it was added. */
async function place(tx: Sql, table: string, row: Row): Promise<boolean> {
  if ((table === 'stock_movements' || table === 'utang_entries') && row.reversesId) {
    // An entry can be undone only once: of two undos, the earlier stays.
    const [other] = await tx.all<Row>(`SELECT * FROM ${table} WHERE reversesId = ?`, [row.reversesId]);
    if (other) {
      const mine = { at: Number(other.at), id: String(other.id) };
      if (earlierUndo(mine, { at: Number(row.at), id: String(row.id) })) return false;
      await tx.run(`DELETE FROM ${table} WHERE id = ?`, [other.id]);
    }
  }
  await insertRow(tx, table, row);
  return true;
}

/**
 * Someone erased on one phone stays erased on all, including what was typed in
 * notes of entries another phone added offline. Changes nothing that is already clean.
 */
async function keepErasedErased(tx: Sql) {
  const own = ['Extra from payment', 'Used to pay debt', 'From left money', 'Written off'];
  const ids = `(SELECT id FROM suki WHERE name = '${ERASED_NAME}')`;
  await tx.run(`UPDATE suki SET note = NULL WHERE name = ? AND note IS NOT NULL`, [ERASED_NAME]);
  await tx.run(
    `UPDATE utang_entries SET note = NULL WHERE sukiId IN ${ids} AND note IS NOT NULL AND note NOT IN (?, ?, ?, ?)`,
    own,
  );
  await tx.run(`UPDATE utang_entries SET reason = ? WHERE sukiId IN ${ids} AND reason IS NOT NULL AND reason <> ?`, [ERASED, ERASED]);
  await tx.run(`UPDATE sales SET voidReason = ? WHERE sukiId IN ${ids} AND voidReason IS NOT NULL AND voidReason <> ?`, [ERASED, ERASED]);
  await tx.run(
    `UPDATE stock_movements SET reason = ? WHERE reason IS NOT NULL AND reason <> ? AND saleId IN (SELECT id FROM sales WHERE sukiId IN ${ids})`,
    [ERASED, ERASED],
  );
}

/** True when this phone has no shop records of its own yet. */
export async function isEmpty(sql: Sql): Promise<boolean> {
  for (const table of ['products', 'suki', 'sales', 'restocks', 'services']) {
    const [{ n }] = await sql.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`);
    if (n > 0) return false;
  }
  return true;
}
