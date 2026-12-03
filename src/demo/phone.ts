/** Demo data lives in its own file, so it can never mix with real records. */
import { randomUUID } from 'expo-crypto';
import { deleteDatabaseAsync } from 'expo-sqlite';

import { openPhoneStore } from '../db/expo';
import { seedDemo } from './seed';
import { summarize } from './summary';

const DEMO_FILE = 'demo.db';

async function withDemo<T>(work: (opened: Awaited<ReturnType<typeof openPhoneStore>>) => Promise<T>): Promise<T> {
  const opened = await openPhoneStore(DEMO_FILE);
  try {
    return await work(opened);
  } finally {
    await opened.close();
  }
}

export const readDemo = () => withDemo(({ store }) => summarize(store, Date.now()));

export const loadDemo = () => withDemo(({ db }) => seedDemo(db, randomUUID, Date.now()));

export async function clearDemo(): Promise<void> {
  // Opening first makes sure there is a file to delete.
  await withDemo(async () => {});
  await deleteDatabaseAsync(DEMO_FILE);
}
