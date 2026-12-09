-- Run once when setting up the service's database (see README.md).
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY, tokenHash TEXT NOT NULL, createdAt INTEGER NOT NULL, size INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS batches (
  n INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, device TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS batches_by_shop ON batches (shop, n);
