/** Backup and restore on the phone: files, sharing and picking. */
import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import { manilaDay } from '../logic/time';
import { parseBackup, type Backup } from './backup';
import { openPhoneStore } from './expo';
import { isSafetyCopy, newestFirst, safetyName, SAFETY_COPIES } from './safety';
import type { Store } from './store';
import { DEMO_FILE, REAL_FILE } from './StoreProvider';

const LAST_BACKUP = 'lastBackupAt';


async function save(file: File, data: Backup): Promise<void> {
  file.create({ overwrite: true });
  await file.write(JSON.stringify(data));
}

const filesIn = (folder: Directory) => folder.list().filter((item): item is File => item instanceof File);

/** The copies made before restores, newest first. Damaged files are skipped. */
export async function safetyCopies(demo: boolean): Promise<{ file: File; backup: Backup }[]> {
  const found = [];
  for (const file of filesIn(new Directory(Paths.document)).filter((f) => isSafetyCopy(f.name, demo))) {
    try {
      found.push({ file, backup: parseBackup(await file.text()) });
    } catch {
      // Not usable, so not offered.
    }
  }
  return newestFirst(found);
}

/** Shared backups wait in the cache for the app that receives them. */
function clearShared(demo: boolean): void {
  for (const file of filesIn(new Directory(Paths.cache))) {
    if (file.name.startsWith('tindatrack-') && file.name.startsWith('tindatrack-DEMO-') === demo) file.delete();
  }
}

/** Removes every copy of this data that the app made on the phone. */
export async function forgetCopies(demo: boolean): Promise<void> {
  clearShared(demo);
  for (const file of filesIn(new Directory(Paths.document))) if (isSafetyCopy(file.name, demo)) file.delete();
}

export async function backupStatus(store: Store, demo: boolean) {
  return {
    products: (await store.listProducts()).length,
    lastBackupAt: Number(await store.getSetting(LAST_BACKUP)) || null,
    canUndoRestore: filesIn(new Directory(Paths.document)).some((f) => isSafetyCopy(f.name, demo)),
  };
}

async function prepare(store: Store, demo: boolean) {
  const now = Date.now();
  const data = await store.exportData(demo);
  const time = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(11, 16).replace(':', '');
  const name = `tindatrack-${demo ? 'DEMO-' : ''}${manilaDay(now)}-${time}.json`;
  return { now, data, name };
}

export async function shareBackup(store: Store, demo: boolean): Promise<void> {
  const { now, data, name } = await prepare(store, demo);
  clearShared(demo);
  const file = new File(Paths.cache, name);
  await save(file, data);
  await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save the backup' });
  // Recorded only after it worked: a failed attempt is not a backup.
  await store.setSetting(LAST_BACKUP, String(now));
}

/** Saves into a folder the person chooses. Returns the file's name. */
export async function saveBackupToPhone(store: Store, demo: boolean): Promise<string> {
  const folder = await Directory.pickDirectoryAsync();
  const { now, data, name } = await prepare(store, demo);
  await folder.createFile(name, 'application/json').write(JSON.stringify(data));
  await store.setSetting(LAST_BACKUP, String(now));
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

async function keepCopyThenRestore(store: Store, backup: Backup): Promise<void> {
  const current = await store.exportData(backup.demo);
  await save(new File(Paths.document, safetyName(backup.demo, current.createdAt)), current);
  await store.restore(backup);
  for (const old of (await safetyCopies(backup.demo)).slice(SAFETY_COPIES)) old.file.delete();
}

/**
 * Demo backups go into the demo file and real ones into the real file. The open
 * store is reused when it holds that file, so it is never opened twice.
 */
export async function restoreBackup(backup: Backup, open: { store: Store; isDemo: boolean }): Promise<void> {
  if (open.isDemo === backup.demo) return keepCopyThenRestore(open.store, backup);
  const other = await openPhoneStore(backup.demo ? DEMO_FILE : REAL_FILE);
  try {
    await keepCopyThenRestore(other.store, backup);
  } finally {
    await other.close();
  }
}
