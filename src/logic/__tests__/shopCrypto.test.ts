import { describe, expect, test } from '@jest/globals';

import { fromText, open, openJson, seal, sealJson, secretsFor, toText } from '../shopCrypto';
import { newShopKey, readShopKey } from '../shopKey';

const { randomBytes } = require('node:crypto') as { randomBytes: (count: number) => Uint8Array };
const random = (count: number) => new Uint8Array(randomBytes(count));
const keyOf = () => readShopKey(newShopKey(random))!;

describe('what is made from the shop key', () => {
  test('is the same on every phone, and different for every key', () => {
    const plain = keyOf();
    expect(secretsFor(plain)).toEqual(secretsFor(plain));
    const other = secretsFor(keyOf());
    const mine = secretsFor(plain);
    expect(other.shopId).not.toBe(mine.shopId);
    expect(other.token).not.toBe(mine.token);
  });

  test('the three secrets differ, so the public id and token give nothing away', () => {
    const s = secretsFor(keyOf());
    expect(s.shopId).toHaveLength(32);
    expect(s.token).toHaveLength(64);
    expect(s.cipherKey).toHaveLength(32);
    expect(s.token).not.toContain(s.shopId);
    expect([...s.cipherKey].map((b) => b.toString(16).padStart(2, '0')).join('')).not.toBe(s.token);
  });

  test('a fixed key always gives the same secrets (so old shops keep working after an update)', () => {
    expect(secretsFor('0123456789ABCDEFGHJK').shopId).toBe('b9490fff1d8c03ec3773234a4b487b8e');
    expect(secretsFor('0123456789ABCDEFGHJK').token).toBe('a89f82f2c6ede678a4bec6c2186a5921fe0a54470485bb1f3be93f1bd1f923b2');
  });
});

describe('scrambling', () => {
  test('what one phone scrambles another phone with the same key can read', () => {
    const plain = keyOf();
    const secrets = secretsFor(plain);
    const text = JSON.stringify({ name: 'Juan Dela Cruz', owes: 15000, note: 'ñ → ₱ 😀' });
    const sealed = seal(secrets, text, random);
    expect(sealed).not.toContain('Juan');
    // Another phone has the same key, so it makes the same secrets.
    expect(open({ ...secrets, cipherKey: secretsFor(plain).cipherKey }, sealed)).toBe(text);
  });

  test('the same text never looks the same twice', () => {
    const secrets = secretsFor(keyOf());
    expect(seal(secrets, 'same', random)).not.toBe(seal(secrets, 'same', random));
  });

  test('a different key, another shop, or any change is refused', () => {
    const plain = keyOf();
    const secrets = secretsFor(plain);
    const sealed = seal(secrets, 'secret', random);
    expect(() => open(secretsFor(keyOf()), sealed)).toThrow('wrong shop key');
    // Same key bits but another shop id: the batch cannot be moved between shops.
    expect(() => open({ ...secrets, shopId: 'f'.repeat(32) }, sealed)).toThrow('wrong shop key');
    const changed = sealed.slice(0, 40) + (sealed[40] === 'A' ? 'B' : 'A') + sealed.slice(41);
    expect(() => open(secrets, changed)).toThrow('wrong shop key');
    expect(() => open(secrets, sealed.slice(0, -2))).toThrow('wrong shop key');
    expect(() => open(secrets, '')).toThrow('wrong shop key');
    expect(() => open(secrets, 'not valid !!')).toThrow('wrong shop key');
  });

  test('a whole batch of shop data goes through unchanged', () => {
    const secrets = secretsFor(keyOf());
    const batch = { format: 1, tables: { suki: [{ id: 'k1', name: 'Ana', note: null, n: 1.5 }] } };
    expect(openJson(secrets, sealJson(secrets, batch, random))).toEqual(batch);
  });

  test('big batches work', () => {
    const secrets = secretsFor(keyOf());
    const text = 'x'.repeat(200_000);
    expect(open(secrets, seal(secrets, text, random))).toBe(text);
  });

  test('refuses weak random numbers', () => {
    expect(() => seal(secretsFor(keyOf()), 'x', () => new Uint8Array(3))).toThrow();
  });
});

describe('text form', () => {
  test('any bytes go there and back', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 31, 100]) {
      const bytes = random(length);
      expect(fromText(toText(bytes))).toEqual(bytes);
    }
    expect(toText(Uint8Array.from([251, 255, 191]))).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(() => fromText('ab=')).toThrow();
    expect(() => fromText('a')).toThrow();
  });
});
