/**
 * A backup is one readable text file (JSON) holding every table. Restoring
 * happens in one transaction: it fully works or nothing changes.
 */
import { ADDED_IN, SCHEMA_VERSION, TABLE_NAMES } from './schema';
import type { Value } from './types';

export const BACKUP_FORMAT = 1;

export type Backup = {
  app: 'tindatrack';
  format: number;
  schemaVersion: number;
  createdAt: number;
  /** Demo backups only ever restore into the demo data. */
  demo: boolean;
  tables: Record<string, Record<string, Value>[]>;
};

const DAMAGED = 'The backup file is damaged or incomplete';

/** Checks that a chosen file really is a backup this app can read. */
export function parseBackup(text: string): Backup {
  let data: Backup;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(DAMAGED);
  }
  if (data?.app !== 'tindatrack') throw new Error('This is not a TindaTrack backup');
  if (data.format !== BACKUP_FORMAT || data.schemaVersion > SCHEMA_VERSION) {
    throw new Error('This is from a newer TindaTrack. Update the app first.');
  }
  // A backup from an older app has no rows for tables added since.
  for (const [name, version] of Object.entries(ADDED_IN)) {
    if (data.schemaVersion < version && data.tables) data.tables[name] = [];
  }
  const complete = TABLE_NAMES.every(
    (name) => Array.isArray(data.tables?.[name]) && data.tables[name].every((row) => row && typeof row === 'object'),
  );
  if (!complete || typeof data.demo !== 'boolean') throw new Error(DAMAGED);
  const keys = data.tables.settings.map((row) => row.key);
  if (!keys.includes('storeId') || !keys.includes('deviceId')) throw new Error(DAMAGED);
  return data;
}
