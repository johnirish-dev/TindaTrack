/**
 * The small online service that passes scrambled shop data between phones.
 *
 * It is a list of numbered batches per shop. A phone adds its new batches, and
 * takes the ones it has not seen. It cannot read anything: batches are
 * scrambled on the phones with a key this service never gets.
 *
 * This file has no Cloudflare parts of its own except the database door
 * (`RelayDb`), so the tests run this same code against an ordinary SQLite.
 */

/** The few things this service asks of its database. Cloudflare D1 provides them. */
export type RelayDb = {
  prepare(sql: string): {
    bind(...values: (string | number)[]): {
      all<T>(): Promise<{ results: T[] }>;
      run(): Promise<unknown>;
    };
  };
  batch(statements: { run(): Promise<unknown> }[]): Promise<unknown>;
};

export type RelayOptions = {
  /** How many shops this service will hold. A family needs one: the rest is a guard against strangers. */
  maxShops?: number;
  /** The most scrambled text one shop may store, in characters. */
  maxShopSize?: number;
  now?: () => number;
};

export const RELAY_VERSION = 1;
const MAX_BODY = 1_000_000;
const MAX_BATCH = 600_000;
const MAX_BATCHES = 20;
const MAX_PAGE = 50;
/** Scrambled text is only letters, digits, - and _. */
const TEXT = /^[A-Za-z0-9_-]+$/;
const HEX = /^[0-9a-f]+$/;

/** The table. Run once when the service is set up. */
export const RELAY_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS shops (
    id TEXT PRIMARY KEY, tokenHash TEXT NOT NULL, createdAt INTEGER NOT NULL, size INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS batches (
    n INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, device TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS batches_by_shop ON batches (shop, n)`,
];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const fail = (status: number, message: string) => json({ error: message }, status);

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Compares without stopping at the first difference. */
function sameText(a: string, b: string): boolean {
  let different = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) different |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return different === 0;
}

export async function handle(request: Request, db: RelayDb, options: RelayOptions = {}): Promise<Response> {
  const { maxShops = 5, maxShopSize = 200_000_000, now = Date.now } = options;
  const url = new URL(request.url);

  if (url.pathname === '/v1/hello') return json({ ok: true, version: RELAY_VERSION });

  const isPush = request.method === 'POST' && url.pathname === '/v1/push';
  const isPull = request.method === 'GET' && url.pathname === '/v1/pull';
  if (!isPush && !isPull) return fail(404, 'Not found');

  const shopId = request.headers.get('x-shop') ?? '';
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!/^[0-9a-f]{32}$/.test(shopId) || !HEX.test(token) || token.length !== 64) return fail(400, 'Not a TindaTrack request');
  const tokenHash = await sha256Hex(token);

  const [shop] = (await db.prepare('SELECT tokenHash, size FROM shops WHERE id = ?').bind(shopId).all<{ tokenHash: string; size: number }>()).results;
  if (shop && !sameText(shop.tokenHash, tokenHash)) return fail(403, 'Wrong shop key');

  if (isPull) {
    // Asking for a shop that does not exist must never make one.
    if (!shop) return fail(404, 'No shop with this key');
    const after = Math.max(0, Math.floor(Number(url.searchParams.get('after') ?? 0)) || 0);
    const limit = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(url.searchParams.get('limit') ?? MAX_PAGE)) || MAX_PAGE));
    const { results } = await db
      .prepare('SELECT n, device, body FROM batches WHERE shop = ? AND n > ? ORDER BY n LIMIT ?')
      .bind(shopId, after, limit + 1)
      .all<{ n: number; device: string; body: string }>();
    const page = results.slice(0, limit);
    return json({ batches: page, last: page.length ? page[page.length - 1].n : after, more: results.length > limit });
  }

  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY) return fail(413, 'Too much at once');
  let body: { device?: unknown; batches?: unknown };
  try {
    body = JSON.parse(await request.text());
  } catch {
    return fail(400, 'Not a TindaTrack request');
  }
  const { device, batches } = body;
  if (
    typeof device !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(device) ||
    !Array.isArray(batches) ||
    batches.length === 0 ||
    batches.length > MAX_BATCHES ||
    batches.some((batch) => typeof batch !== 'string' || batch.length > MAX_BATCH || !TEXT.test(batch))
  ) {
    return fail(400, 'Not a TindaTrack request');
  }
  const added = (batches as string[]).reduce((sum, batch) => sum + batch.length, 0);

  const statements = [];
  if (!shop) {
    const [{ n }] = (await db.prepare('SELECT COUNT(*) AS n FROM shops').bind().all<{ n: number }>()).results;
    if (n >= maxShops) return fail(403, 'This service cannot take another shop');
    statements.push(db.prepare('INSERT INTO shops (id, tokenHash, createdAt, size) VALUES (?, ?, ?, 0)').bind(shopId, tokenHash, now()));
  } else if (shop.size + added > maxShopSize) {
    return fail(413, 'This shop has used up its space');
  }
  for (const batch of batches as string[]) {
    statements.push(db.prepare('INSERT INTO batches (shop, device, at, body) VALUES (?, ?, ?, ?)').bind(shopId, device, now(), batch));
  }
  statements.push(db.prepare('UPDATE shops SET size = size + ? WHERE id = ?').bind(added, shopId));
  // All together or none: a half-saved push would be sent again by the phone.
  await db.batch(statements);
  const [last] = (await db.prepare('SELECT MAX(n) AS n FROM batches WHERE shop = ?').bind(shopId).all<{ n: number }>()).results;
  return json({ ok: true, last: last.n });
}
