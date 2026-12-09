/**
 * @jest-environment node
 */
import { expect, test } from '@jest/globals';

import { open, openJson, sealJson, secretsFor } from '../../logic/shopCrypto';
import { newShopKey, readShopKey } from '../../logic/shopKey';
import type { Changes } from '../sync';
import { openStore } from '../store';
import { memoryDb } from '../testing/nodeDb';

const { randomBytes } = require('node:crypto') as { randomBytes: (count: number) => Uint8Array };
const random = (count: number) => new Uint8Array(randomBytes(count));

let n = 0;
const phone = () => openStore(memoryDb(), { newId: () => `s${(n += 1)}`, now: () => 1000 + n });

test('shop records go out scrambled, and another phone with the key reads them', async () => {
  const plain = readShopKey(newShopKey(random))!;
  const secrets = secretsFor(plain);
  const a = await phone();
  const b = await phone();
  await b.shop.joinShop(a.shop.id());
  await a.shop.setKey(plain);
  expect(await a.shop.key()).toBe(plain);
  expect(await b.shop.key()).toBeUndefined();

  await a.addSuki('Juan Dela Cruz');
  const { changes } = await a.shop.next(100);
  const sealed = sealJson(secrets, changes, random);
  // What the service would hold: no names, and nothing it can read.
  expect(sealed).not.toContain('Juan');
  expect(sealed).not.toContain('suki');

  // The second phone types the same key and reads it.
  await b.shop.setKey(plain);
  const received = openJson<Changes>(secretsFor((await b.shop.key())!), sealed);
  await b.shop.receive(received);
  expect((await b.listBalances())[0].name).toBe('Juan Dela Cruz');

  // Someone with another key, or a changed batch, gets nothing.
  expect(() => open(secretsFor(readShopKey(newShopKey(random))!), sealed)).toThrow('wrong shop key');
});
