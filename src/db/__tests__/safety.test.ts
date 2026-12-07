/**
 * The safety copies, with a pretend phone file system.
 * @jest-environment node
 */
import { beforeEach, expect, jest, test } from '@jest/globals';

import { forgetCopies, restoreBackup, safetyCopies } from '../backupPhone';
import { openStore, type Store } from '../store';
import { memoryDb } from '../testing/nodeDb';

const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => {
  class File {
    path: string;
    constructor(folder: string | { path: string }, name?: string) {
      this.path = name ? `${typeof folder === 'string' ? folder : folder.path}/${name}` : String(folder);
    }
    get name() {
      return this.path.split('/').pop()!;
    }
    create() {}
    async write(text: string) {
      mockFiles.set(this.path, text);
    }
    async text() {
      return mockFiles.get(this.path)!;
    }
    delete() {
      mockFiles.delete(this.path);
    }
  }
  class Directory {
    path: string;
    constructor(path: string) {
      this.path = path;
    }
    list() {
      return [...mockFiles.keys()].filter((p) => p.startsWith(`${this.path}/`)).map((p) => new File(p));
    }
  }
  return { File, Directory, Paths: { document: 'doc', cache: 'cache' } };
});
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('../expo', () => ({}));
jest.mock('../StoreProvider', () => ({}));

let store: Store;
let id = 0;
let clock = 1000;

beforeEach(async () => {
  mockFiles.clear();
  store = await openStore(memoryDb(), { newId: () => `s${(id += 1)}`, now: () => (clock += 1) });
});

test('keeps the 3 newest copies, and erasing removes all of this data only', async () => {
  mockFiles.set('doc/bago-i-restore-demo.json', 'x');
  mockFiles.set('cache/tindatrack-2026-12-07-0900.json', 'x');
  mockFiles.set('cache/tindatrack-DEMO-2026-12-07-0900.json', 'x');
  const backup = await store.exportData(false);
  const made = [];
  for (let i = 0; i < 5; i++) {
    await restoreBackup(backup, { store, isDemo: false });
    made.push(clock);
  }
  const copies = await safetyCopies(false);
  expect(copies).toHaveLength(3);
  expect(copies[0].backup.createdAt).toBeGreaterThan(copies[2].backup.createdAt);

  await forgetCopies(false);
  expect([...mockFiles.keys()].sort()).toEqual(['cache/tindatrack-DEMO-2026-12-07-0900.json', 'doc/bago-i-restore-demo.json']);
});
