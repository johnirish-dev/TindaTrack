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

/** Cash-in, cash-out and load: added in version 2. */
const SERVICES = `kind TEXT NOT NULL CHECK (kind IN ('cashin', 'cashout', 'load')),
    amountCentavos INTEGER NOT NULL CHECK (amountCentavos > 0),
    feeCentavos INTEGER NOT NULL CHECK (feeCentavos >= 0), at INTEGER NOT NULL,
    voidedAt INTEGER, voidReason TEXT`;

const VERSION_1_TABLES = Object.keys(TABLES);

export const TABLE_NAMES = [...VERSION_1_TABLES, 'services', 'price_groups', 'stock_marks'];

/** Tables a backup of an older version does not have. */
export const ADDED_IN: Record<string, number> = { services: 2, price_groups: 6, stock_marks: 7 };

const VERSION_1 = [
  // CHECK rules must come after all columns, so the common columns go first.
  ...Object.entries(TABLES).map(([name, columns]) => `CREATE TABLE ${name} (${COMMON}, ${columns});`),
  ...VERSION_1_TABLES.map((name) => `CREATE INDEX ${name}_seq ON ${name} (seq);`),
  `CREATE UNIQUE INDEX barcode_once ON product_barcodes (storeId, barcode) WHERE deletedAt IS NULL;`,
  // An entry can be undone only once.
  `CREATE UNIQUE INDEX movement_undo_once ON stock_movements (reversesId) WHERE reversesId IS NOT NULL;`,
  `CREATE UNIQUE INDEX utang_undo_once ON utang_entries (reversesId) WHERE reversesId IS NOT NULL;`,
  `CREATE INDEX movements_by_product ON stock_movements (productId);`,
  `CREATE INDEX utang_by_suki ON utang_entries (sukiId);`,
  `CREATE INDEX sales_by_time ON sales (at);`,
].join('\n');

const VERSION_2 = [
  // Where a product comes from: NULL is bought, else 'grown' or 'made'.
  'ALTER TABLE products ADD COLUMN source TEXT DEFAULT NULL;',
  'ALTER TABLE products ADD COLUMN madeFrom TEXT DEFAULT NULL;',
  // 'gcash' when paid that way; on a utang charge, 'lent' means cash was lent.
  'ALTER TABLE sales ADD COLUMN via TEXT DEFAULT NULL;',
  'ALTER TABLE utang_entries ADD COLUMN via TEXT DEFAULT NULL;',
  // 'harvest', 'made' or 'used' (for making); batchId joins one such action.
  'ALTER TABLE stock_movements ADD COLUMN why TEXT DEFAULT NULL;',
  'ALTER TABLE stock_movements ADD COLUMN batchId TEXT DEFAULT NULL;',
  `CREATE TABLE services (${COMMON}, ${SERVICES});`,
  'CREATE INDEX services_seq ON services (seq);',
  'CREATE INDEX services_by_time ON services (at);',
].join('\n');

const VERSION_3 = [
  // A payment made for one day's utang is for that day, such as "2026-12-07".
  'ALTER TABLE utang_entries ADD COLUMN forDay TEXT DEFAULT NULL;',
].join('\n');

// Reports add up sale lines by sale; this keeps that fast with years of sales.
const VERSION_4 = 'CREATE INDEX sale_lines_by_sale ON sale_lines (saleId);';

/**
 * The tables phones share. Settings stay on each phone (the unfinished sale, the
 * seller name), and so does the shopping list, which is one phone's plan.
 */
const SYNCED_IN_VERSION_5 = [
  'products',
  'product_units',
  'product_barcodes',
  'suki',
  'sales',
  'sale_lines',
  'restocks',
  'restock_lines',
  'stock_movements',
  'utang_entries',
  'services',
];

export const SYNCED_TABLES = [...SYNCED_IN_VERSION_5, 'price_groups', 'stock_marks'];

/** Notes every added or changed row of one table, to be sent to the other phones. */
const noteChanges = (name: string) =>
  ['INSERT', 'UPDATE'].map(
    (when) =>
      `CREATE TRIGGER ${name}_noted_${when.toLowerCase()} AFTER ${when} ON ${name}
         WHEN (SELECT value FROM sync_state WHERE key = 'applying') = '0'
         BEGIN INSERT INTO sync_outbox (tbl, rowId) VALUES ('${name}', NEW.id); END;`,
  );

// Sharing between phones. A trigger notes every row that is added or changed, so
// no way of writing data can be missed. The notes are skipped while another
// phone's records are being applied. Existing rows are noted once, so they go
// out on the first sync.
const VERSION_5 = [
  // Two rows of one action (a payment and the extra kept as left money) share a pair id.
  'ALTER TABLE utang_entries ADD COLUMN pairId TEXT DEFAULT NULL;',
  // Two phones may give one barcode to different items while apart. Both rows stay;
  // a scan finds the older one (see findByBarcode), the same on every phone.
  'DROP INDEX barcode_once;',
  'CREATE INDEX barcode_lookup ON product_barcodes (storeId, barcode);',
  'CREATE TABLE sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);',
  "INSERT INTO sync_state (key, value) VALUES ('applying', '0'), ('pushed', '0');",
  'CREATE TABLE sync_outbox (n INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, rowId TEXT NOT NULL);',
  ...SYNCED_IN_VERSION_5.flatMap((name) => [
    ...noteChanges(name),
    `INSERT INTO sync_outbox (tbl, rowId) SELECT '${name}', id FROM ${name} ORDER BY seq;`,
  ]),
].join('\n');

// Deals such as "3 for ₱5". A group holds its prices as one value, so the
// newest change replaces the whole set. A product's own deal is a group with
// no name and one product.
const VERSION_6 = [
  `CREATE TABLE price_groups (${COMMON}, name TEXT NOT NULL, deals TEXT NOT NULL);`,
  'CREATE INDEX price_groups_seq ON price_groups (seq);',
  'ALTER TABLE products ADD COLUMN priceGroupId TEXT DEFAULT NULL;',
  ...noteChanges('price_groups'),
].join('\n');

// Items that are only checked, and ways of selling that are not measured
// against the stock (a kilo of something counted by piece, a glass from a
// bottle). Marks ("running low") are a list of entries, so marking on one phone
// never overwrites a price changed on another.
const VERSION_7 = [
  // NULL keeps a stock number; 'check' keeps none.
  'ALTER TABLE products ADD COLUMN tracking TEXT DEFAULT NULL;',
  // Another way of selling: its own price and cost, and no stock change.
  'ALTER TABLE product_units ADD COLUMN separate INTEGER NOT NULL DEFAULT 0;',
  'ALTER TABLE product_units ADD COLUMN costCentavos INTEGER DEFAULT NULL;',
  'ALTER TABLE product_units ADD COLUMN anyAmount INTEGER NOT NULL DEFAULT 0;',
  // Set on a sale line sold another way; its baseQty is then thousandths of that way.
  'ALTER TABLE sale_lines ADD COLUMN way TEXT DEFAULT NULL;',
  `CREATE TABLE stock_marks (${COMMON}, productId TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('ok', 'low', 'out')), at INTEGER NOT NULL);`,
  'CREATE INDEX stock_marks_seq ON stock_marks (seq);',
  'CREATE INDEX marks_by_product ON stock_marks (productId);',
  ...noteChanges('stock_marks'),
].join('\n');

/** One entry per version. Never edit a released one: add the next. */
export const MIGRATIONS = [VERSION_1, VERSION_2, VERSION_3, VERSION_4, VERSION_5, VERSION_6, VERSION_7];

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
