/** Backup and restore on the phone: files, sharing and picking. */
import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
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

async function prepare(demo: boolean) {
  const now = Date.now();
  const data = await withStore(demo, (store) => store.exportData(demo));
  const time = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(11, 16).replace(':', '');
  const name = `tindatrack-${demo ? 'DEMO-' : ''}${manilaDay(now)}-${time}.json`;
  return { now, data, name };
}

/** Recorded only after saving worked: a failed attempt is not a backup. */
const remember = (demo: boolean, at: number) => withStore(demo, (store) => store.setSetting(LAST_BACKUP, String(at)));

export async function shareBackup(demo: boolean): Promise<void> {
  const { now, data, name } = await prepare(demo);
  const file = new File(Paths.cache, name);
  await save(file, data);
  await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'I-save ang backup' });
  await remember(demo, now);
}

/** Saves into a folder the person chooses. Returns the file's name. */
export async function saveBackupToPhone(demo: boolean): Promise<string> {
  const folder = await Directory.pickDirectoryAsync();
  const { now, data, name } = await prepare(demo);
  await folder.createFile(name, 'application/json').write(JSON.stringify(data));
  await remember(demo, now);
  return name;
}

/** Null when the person closes the file chooser. */
export async function pickBackup(): Promise<Backup | null> {
  // Read the chosen file where it is. A temporary copy can land in a folder the
  // app is not allowed to read, for example inside Expo Go.
  const picked = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: false });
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
