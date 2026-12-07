/**
 * Demo data lives in its own file, so it can never mix with real records.
 * Call these only while the app's own store is closed (see changeData).
 */
import { randomUUID } from 'expo-crypto';
import { deleteDatabaseAsync } from 'expo-sqlite';

import { forgetCopies } from '../db/backupPhone';
import { openPhoneStore } from '../db/expo';
import { DEMO_FILE } from '../db/StoreProvider';
import { seedDemo } from './seed';

export async function loadDemo(): Promise<void> {
  const { db, close } = await openPhoneStore(DEMO_FILE);
  try {
    await seedDemo(db, randomUUID, Date.now());
  } finally {
    await close();
  }
}

export async function clearDemo(): Promise<void> {
  // Opening first makes sure there is a file to delete.
  await (await openPhoneStore(DEMO_FILE)).close();
  await deleteDatabaseAsync(DEMO_FILE);
  await forgetCopies(true);
}
