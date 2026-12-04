/** Backup and restore on the phone: files, sharing and picking. */
import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import { manilaDay } from '../logic/time';
import { parseBackup, type Backup } from './backup';
import { openPhoneStore } from './expo';
import type { Store } from './store';

const REAL_FILE = 'tindatrack.db';
const DEMO_FILE = 'demo.db';
const LAST_BACKUP = 'lastBackupAt';

const safetyFile = (demo: boolean) => new File(Paths.document, demo ? 'bago-i-restore-demo.json' : 'bago-i-restore.json');

async function withStore<T>(demo: boolean, work: (store: Store) => Promise<T>): Promise<T> {
  const { store, close } = await openPhoneStore(demo ? DEMO_FILE : REAL_FILE);
  try {
    return await work(store);
  } finally {
    await close();
  }
}

async function save(file: File, data: Backup): Promise<void> {
  file.create({ overwrite: true });
  await file.write(JSON.stringify(data));
}

/** While demo data is loaded, it is what the More screen works on. */
export async function status() {
  const demo = await withStore(true, async (store) => (await store.listProducts()).length > 0);
  return withStore(demo, async (store) => ({
    demo,
    products: (await store.listProducts()).length,
    lastBackupAt: Number(await store.getSetting(LAST_BACKUP)) || null,
    canUndoRestore: safetyFile(demo).exists,
  }));
}

export async function shareBackup(demo: boolean): Promise<void> {
  const now = Date.now();
  const data = await withStore(demo, (store) => store.exportData(demo));
  const time = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(11, 16).replace(':', '');
  const file = new File(Paths.cache, `tindatrack-${demo ? 'DEMO-' : ''}${manilaDay(now)}-${time}.json`);
  await save(file, data);
  await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'I-save ang backup' });
  // Only now: a failed save or share must not look like a backup.
  await withStore(demo, (store) => store.setSetting(LAST_BACKUP, String(now)));
}

/** Null when the person closes the file chooser. */
export async function pickBackup(): Promise<Backup | null> {
  const picked = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (picked.canceled) return null;
  return parseBackup(await new File(picked.assets[0].uri).text());
}

/** Keeps a copy of what is there now, then replaces it. */
export function restoreBackup(backup: Backup): Promise<void> {
  return withStore(backup.demo, async (store) => {
    await save(safetyFile(backup.demo), await store.exportData(backup.demo));
    await store.restore(backup);
  });
}

export async function undoRestore(demo: boolean): Promise<void> {
  await restoreBackup(parseBackup(await safetyFile(demo).text()));
}
