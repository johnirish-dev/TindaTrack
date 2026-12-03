import type { Db } from './types';

/** Every row has these, ready for sync between phones later. */
const COMMON = `
  id TEXT PRIMARY KEY,
  storeId TEXT NOT NULL,
  deviceId TEXT NOT NULL,
  seq INTEGER NOT NULL,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  deletedAt INTEGER`;

const TABLES: Record<string, string> = {
  settings: `key TEXT NOT NULL UNIQUE, value TEXT NOT NULL`,
  products: `name TEXT NOT NULL, category TEXT NOT NULL,
    baseUnit TEXT NOT NULL CHECK (baseUnit IN ('piece', 'gram')),
    lowStockQty INTEGER NOT NULL`,
  product_units: `productId TEXT NOT NULL, label TEXT NOT NULL,
    baseQty INTEGER NOT NULL CHECK (baseQty > 0), priceCentavos INTEGER,
    isSale INTEGER NOT NULL, isPurchase INTEGER NOT NULL, quickButton INTEGER NOT NULL`,
  product_barcodes: `productId TEXT NOT NULL, unitId TEXT, barcode TEXT NOT NULL`,
  suki: `name TEXT NOT NULL, note TEXT`,
  sales: `at INTEGER NOT NULL, payment TEXT NOT NULL CHECK (payment IN ('cash', 'utang')),
    sukiId TEXT, totalCentavos INTEGER NOT NULL, userName TEXT NOT NULL,
    voidedAt INTEGER, voidReason TEXT`,
  sale_lines: `saleId TEXT NOT NULL, productId TEXT NOT NULL, label TEXT NOT NULL,
    count INTEGER NOT NULL, baseQty INTEGER NOT NULL,
    totalCentavos INTEGER NOT NULL, costCentavos INTEGER NOT NULL`,
  restocks: `at INTEGER NOT NULL, place TEXT NOT NULL, voidedAt INTEGER, voidReason TEXT`,
  restock_lines: `restockId TEXT NOT NULL, productId TEXT NOT NULL, label TEXT NOT NULL,
    count INTEGER NOT NULL, packQty INTEGER NOT NULL,
    packCostCentavos INTEGER NOT NULL, paidCentavos INTEGER NOT NULL`,
  stock_movements: `productId TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('sale', 'restock', 'count', 'household', 'spoilage', 'return')),
    qty INTEGER NOT NULL, paidCentavos INTEGER, at INTEGER NOT NULL,
    saleId TEXT, restockId TEXT, countedQty INTEGER, reversesId TEXT, reason TEXT,
    CHECK (reversesId IS NOT NULL OR type <> 'sale' OR qty < 0),
    CHECK (reversesId IS NOT NULL OR type <> 'restock' OR qty > 0)`,
  utang_entries: `sukiId TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('charge', 'payment', 'deposit', 'withdrawal')),
    amountCentavos INTEGER NOT NULL, at INTEGER NOT NULL,
    saleId TEXT, note TEXT, reversesId TEXT, reason TEXT,
    CHECK ((reversesId IS NULL AND amountCentavos > 0) OR (reversesId IS NOT NULL AND amountCentavos < 0))`,
  shopping_items: `productId TEXT NOT NULL, packs INTEGER NOT NULL, packQty INTEGER NOT NULL,
    packCostCentavos INTEGER NOT NULL, boughtQty INTEGER NOT NULL`,
};

export const TABLE_NAMES = Object.keys(TABLES);

const VERSION_1 = [
  // CHECK rules must come after all columns, so the common columns go first.
  ...Object.entries(TABLES).map(([name, columns]) => `CREATE TABLE ${name} (${COMMON}, ${columns});`),
  ...TABLE_NAMES.map((name) => `CREATE INDEX ${name}_seq ON ${name} (seq);`),
  `CREATE UNIQUE INDEX barcode_once ON product_barcodes (storeId, barcode) WHERE deletedAt IS NULL;`,
  // An entry can be undone only once.
  `CREATE UNIQUE INDEX movement_undo_once ON stock_movements (reversesId) WHERE reversesId IS NOT NULL;`,
  `CREATE UNIQUE INDEX utang_undo_once ON utang_entries (reversesId) WHERE reversesId IS NOT NULL;`,
  `CREATE INDEX movements_by_product ON stock_movements (productId);`,
  `CREATE INDEX utang_by_suki ON utang_entries (sukiId);`,
  `CREATE INDEX sales_by_time ON sales (at);`,
].join('\n');

/** One entry per version. Never edit a released one: add the next. */
const MIGRATIONS = [VERSION_1];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: Db): Promise<void> {
  const [{ user_version: version }] = await db.all<{ user_version: number }>('PRAGMA user_version');
  if (version > SCHEMA_VERSION) throw new Error('This data is from a newer TindaTrack. Update the app.');
  for (let next = version; next < SCHEMA_VERSION; next++) {
    await db.transaction(async (tx) => {
      await tx.exec(MIGRATIONS[next]);
      await tx.exec(`PRAGMA user_version = ${next + 1}`);
    });
  }
}
