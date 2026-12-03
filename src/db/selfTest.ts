// Temporary: checks the database on a real phone, using a throwaway file.
import { deleteDatabaseAsync } from 'expo-sqlite';

import { openPhoneStore } from './expo';

export async function runSelfTest(): Promise<string[]> {
  const fileName = `selftest-${Date.now()}.db`;
  const report: string[] = [];
  const check = (name: string, passed: boolean) => report.push(`${passed ? 'PASS' : 'FAIL'}  ${name}`);
  const { store, db, close } = await openPhoneStore(fileName);

  try {
    const product = {
      name: 'Self-test',
      category: 'Test',
      baseUnit: 'piece' as const,
      lowStockQty: 1,
      units: [{ label: 'piraso', baseQty: 1, priceCentavos: 1500, barcodes: ['036000291452'] }],
      opening: { qty: 10, paidCentavos: 12500 },
    };
    const productId = await store.addProduct(product);
    check('find barcode', (await store.findByBarcode('0036000291452'))?.productId === productId);

    const stock = async () => (await store.listProducts())[0].stock;
    const started = Date.now();
    const saleId = await store.recordSale({
      payment: 'cash',
      userName: 'Test',
      lines: [{ productId, label: 'piraso', count: 2, baseQty: 2, totalCentavos: 3000 }],
    });
    const saleMs = Date.now() - started;
    check('sale takes stock', (await stock()) === 8);
    await store.voidSale(saleId, 'test');
    check('undo returns stock', (await stock()) === 10);

    let refused = false;
    await store.addProduct(product).catch(() => (refused = true));
    check('duplicate barcode refused', refused);
    check('nothing left half-saved', (await store.listProducts()).length === 1);

    const [{ v }] = await db.all<{ v: string }>('SELECT sqlite_version() AS v');
    const [{ user_version }] = await db.all<{ user_version: number }>('PRAGMA user_version');
    report.push(`SQLite ${v}, schema ${user_version}, one sale: ${saleMs} ms`);
  } finally {
    await close();
    await deleteDatabaseAsync(fileName);
  }
  return report;
}
