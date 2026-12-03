/**
 * The only door to storage. The app uses expo-sqlite, tests use the SQLite
 * built into Node, and a web version could supply its own later.
 */
export type Value = string | number | null;

export type Sql = {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: Value[]): Promise<void>;
  all<T>(sql: string, params?: Value[]): Promise<T[]>;
};

export type Db = Sql & {
  /** Everything inside succeeds together or not at all. */
  transaction<T>(work: (tx: Sql) => Promise<T>): Promise<T>;
};

/** Runs transactions one at a time, so two taps cannot write over each other. */
export function oneAtATime() {
  let last: Promise<unknown> = Promise.resolve();
  return function queue<T>(work: () => Promise<T>): Promise<T> {
    const result = last.then(work);
    last = result.catch(() => {});
    return result;
  };
}
