/**
 * For tests only: the relay service's real code (relay/handler.ts), running on
 * the SQLite inside Node instead of Cloudflare, behind a `fetch` like the phone's.
 */
import { handle, RELAY_SCHEMA, type RelayDb, type RelayOptions } from '../../../relay/handler';

type NodeDatabase = {
  exec(sql: string): void;
  prepare(sql: string): { run(...params: unknown[]): unknown; all(...params: unknown[]): object[] };
};

function d1Like(): RelayDb {
  const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => NodeDatabase };
  const database = new DatabaseSync(':memory:');
  for (const statement of RELAY_SCHEMA) database.exec(statement);
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        all: async <T>() => ({ results: database.prepare(sql).all(...values).map((row) => ({ ...row }) as T) }),
        run: async () => {
          database.prepare(sql).run(...values);
        },
      }),
    }),
    batch: async (statements) => {
      database.exec('BEGIN');
      try {
        for (const statement of statements) await statement.run();
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export type PretendRelay = {
  fetch: typeof fetch;
  /** Everything the service holds, to check that it holds nothing readable. */
  everything(): Promise<string>;
  /** Makes the next requests fail, like a phone with no signal. */
  offline: boolean;
};

export function pretendRelay(options: RelayOptions = {}): PretendRelay {
  const db = d1Like();
  const relay: PretendRelay = {
    offline: false,
    fetch: async (input, init) => {
      if (relay.offline) throw new TypeError('Network request failed');
      return handle(new Request(String(input), init), db, options);
    },
    everything: async () => {
      const shops = await db.prepare('SELECT * FROM shops').bind().all();
      const batches = await db.prepare('SELECT * FROM batches').bind().all();
      return JSON.stringify([shops.results, batches.results]);
    },
  };
  return relay;
}
