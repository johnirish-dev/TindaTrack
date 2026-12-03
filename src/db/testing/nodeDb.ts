/** For tests only: the same door to storage, using the SQLite inside Node. */
import { oneAtATime, type Db, type Sql, type Value } from '../types';

type NodeDatabase = {
  exec(sql: string): void;
  prepare(sql: string): { run(...params: Value[]): unknown; all(...params: Value[]): object[] };
};

export function memoryDb(): Db {
  const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => NodeDatabase };
  const database = new DatabaseSync(':memory:');
  const sql: Sql = {
    exec: async (text) => database.exec(text),
    run: async (text, params = []) => {
      database.prepare(text).run(...params);
    },
    all: async <T>(text: string, params: Value[] = []) =>
      database.prepare(text).all(...params).map((row) => ({ ...row }) as T),
  };
  const queue = oneAtATime();
  return {
    ...sql,
    transaction: (work) =>
      queue(async () => {
        database.exec('BEGIN');
        try {
          const result = await work(sql);
          database.exec('COMMIT');
          return result;
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }
      }),
  };
}
