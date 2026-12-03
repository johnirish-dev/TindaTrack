/** Connects the data layer to the database on the phone. */
import { randomUUID } from 'expo-crypto';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { openStore } from './store';
import { oneAtATime, type Db, type Sql } from './types';

type Connection = Pick<SQLiteDatabase, 'execAsync' | 'runAsync' | 'getAllAsync'>;

function wrap(connection: Connection): Sql {
  return {
    exec: (sql) => connection.execAsync(sql),
    run: async (sql, params = []) => {
      await connection.runAsync(sql, params);
    },
    all: <T>(sql: string, params: Parameters<Sql['all']>[1] = []) => connection.getAllAsync<T>(sql, params),
  };
}

export async function openPhoneStore(fileName: string) {
  const database = await openDatabaseAsync(fileName);
  await database.execAsync('PRAGMA journal_mode = WAL');
  const queue = oneAtATime();
  const db: Db = {
    ...wrap(database),
    transaction: <T>(work: (tx: Sql) => Promise<T>) =>
      queue(async () => {
        let result!: T;
        // "Exclusive" keeps other queries from slipping into the middle.
        await database.withExclusiveTransactionAsync(async (transaction) => {
          result = await work(wrap(transaction));
        });
        return result;
      }),
  };
  const store = await openStore(db, { newId: randomUUID, now: Date.now });
  return { store, db, close: () => database.closeAsync() };
}
