import { describe, expect, test } from '@jest/globals';

import { newShopKey, readShopKey, showShopKey } from '../shopKey';

const bytes = (seed: number) => (count: number) => Uint8Array.from({ length: count }, (_, i) => (seed * 31 + i * 17) % 256);

describe('the shop key', () => {
  test('is shown in groups of five and read back the same', () => {
    const key = newShopKey(bytes(7));
    expect(key).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/);
    expect(key).not.toMatch(/[ILOU]/);
    const plain = readShopKey(key)!;
    expect(plain).toHaveLength(20);
    expect(showShopKey(plain)).toBe(key);
  });

  test('different random bytes give different keys', () => {
    expect(newShopKey(bytes(1))).not.toBe(newShopKey(bytes(2)));
  });

  test('typing in small letters, with spaces or without dashes, still works', () => {
    const key = newShopKey(bytes(3));
    const plain = readShopKey(key)!;
    expect(readShopKey(key.toLowerCase())).toBe(plain);
    expect(readShopKey(` ${key.replace(/-/g, ' ')} `)).toBe(plain);
    expect(readShopKey(plain)).toBe(plain);
  });

  test('a letter that looks like another is read as that one', () => {
    const plain = readShopKey(newShopKey(bytes(5)))!;
    const typed = plain.replace(/0/g, 'O').replace(/1/g, 'l');
    expect(readShopKey(typed)).toBe(plain);
  });

  test('a mistyped key is refused, whichever character is wrong', () => {
    const plain = readShopKey(newShopKey(bytes(9)))!;
    const symbols = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    for (let i = 0; i < plain.length; i++) {
      const other = symbols[(symbols.indexOf(plain[i]) + 5) % 32];
      expect(readShopKey(plain.slice(0, i) + other + plain.slice(i + 1))).toBeNull();
    }
  });

  test('two neighbours swapped are noticed', () => {
    const plain = readShopKey(newShopKey(bytes(11)))!;
    for (let i = 0; i < 18; i++) {
      if (plain[i] === plain[i + 1]) continue;
      const swapped = plain.slice(0, i) + plain[i + 1] + plain[i] + plain.slice(i + 2);
      expect(readShopKey(swapped)).toBeNull();
    }
  });

  test('too short, too long, or odd characters are refused', () => {
    expect(readShopKey('')).toBeNull();
    expect(readShopKey('ABCDE-FGHJK')).toBeNull();
    expect(readShopKey(`${newShopKey(bytes(2))}A`)).toBeNull();
    expect(readShopKey('!!!!!-!!!!!-!!!!!-!!!!!')).toBeNull();
    expect(() => newShopKey(() => new Uint8Array(3))).toThrow();
  });
});
