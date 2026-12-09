/**
 * Keeps this phone and the others of the shop in step, through the relay
 * service. Everything sent is scrambled with the shop key first.
 *
 * Safe to run at any time and as often as wanted: the same records arriving
 * twice change nothing, and a sync cut short simply carries on next time.
 */
import { openJson, sealJson, secretsFor, type ShopSecrets } from '../logic/shopCrypto';
import type { Store } from './store';
import type { Changes } from './sync';

export const SYNC_PULLED = 'syncPulled';
export const SYNC_AT = 'syncAt';

export type SyncResult = { pushed: number; pulled: number; at: number };

/** What went wrong, in words for the person, and a short kind for the screen. */
export class SyncProblem extends Error {
  constructor(
    message: string,
    readonly kind: 'off' | 'internet' | 'key' | 'shop' | 'update' | 'other',
  ) {
    super(message);
  }
}

export type SyncIo = {
  /** The service's address, such as https://tindatrack.example.workers.dev */
  url: string;
  fetch: typeof fetch;
  random: (count: number) => Uint8Array;
  now?: () => number;
  /** Rows in one batch. Small by default, so one request is always small. */
  batchRows?: number;
};

const BATCH_ROWS = 150;
const PAGE = 20;

const running = new WeakMap<Store, Promise<SyncResult>>();

/** One sync at a time per phone: a second request joins the one already going. */
export function syncNow(store: Store, io: SyncIo): Promise<SyncResult> {
  const going = running.get(store);
  if (going) return going;
  const work = run(store, io).finally(() => running.delete(store));
  running.set(store, work);
  return work;
}

async function call(io: SyncIo, secrets: ShopSecrets, path: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await io.fetch(`${io.url.replace(/\/+$/, '')}${path}`, {
      ...init,
      headers: { 'x-shop': secrets.shopId, authorization: `Bearer ${secrets.token}`, 'content-type': 'application/json' },
    });
  } catch {
    throw new SyncProblem('No internet connection. Your sales are saved and will be shared later.', 'internet');
  }
  if (response.ok) return response.json();
  if (response.status === 403) throw new SyncProblem('This shop key does not match. Check the key.', 'key');
  if (response.status === 404) throw new SyncProblem('No shop was found with this key. Check the key.', 'shop');
  throw new SyncProblem('The sharing service had a problem. Try again later.', 'other');
}

async function run(store: Store, io: SyncIo): Promise<SyncResult> {
  const plain = await store.shop.key();
  if (!plain) throw new SyncProblem('This phone is not connected to a shop yet.', 'off');
  if (!io.url) throw new SyncProblem('Sharing is not set up in this version of the app.', 'off');
  const secrets = secretsFor(plain);
  const device = store.shop.deviceId();
  let pushed = 0;
  let pulled = 0;

  // Send what this phone has added or changed.
  while (!(await store.shop.upToDate())) {
    const { changes, upTo, count } = await store.shop.next(io.batchRows ?? BATCH_ROWS);
    if (count > 0) {
      await call(io, secrets, '/v1/push', {
        method: 'POST',
        body: JSON.stringify({ device, batches: [sealJson(secrets, changes, io.random)] }),
      });
      pushed += count;
    }
    // Marked only after the service has it, so a failed send is sent again.
    await store.shop.sent(upTo);
  }

  // Take what the other phones sent.
  let after = Number(await store.getSetting(SYNC_PULLED)) || 0;
  for (;;) {
    const page: { batches: { n: number; device: string; body: string }[]; last: number; more: boolean } = await call(
      io,
      secrets,
      `/v1/pull?after=${after}&limit=${PAGE}`,
    );
    for (const batch of page.batches) {
      if (batch.device !== device) {
        let changes: Changes;
        try {
          changes = openJson<Changes>(secrets, batch.body);
        } catch {
          throw new SyncProblem('This shop key does not match the shop data. Check the key.', 'key');
        }
        try {
          const result = await store.shop.receive(changes, true);
          pulled += result.added + result.changed;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (/newer TindaTrack/.test(message)) throw new SyncProblem('Update the app to keep sharing with the other phones.', 'update');
          if (/different shop/.test(message)) {
            throw new SyncProblem('This phone already has its own records, so it cannot join another shop.', 'shop');
          }
          throw error;
        }
      }
    }
    after = page.last;
    await store.setSetting(SYNC_PULLED, String(after));
    if (!page.more) break;
  }

  const at = (io.now ?? Date.now)();
  await store.setSetting(SYNC_AT, String(at));
  return { pushed, pulled, at };
}

/** For the screen: whether this phone is connected, when it last shared, and whether anything waits. */
export async function syncStatus(store: Store) {
  return {
    connected: !!(await store.shop.key()),
    lastAt: Number(await store.getSetting(SYNC_AT)) || null,
    waiting: !(await store.shop.upToDate()),
  };
}
