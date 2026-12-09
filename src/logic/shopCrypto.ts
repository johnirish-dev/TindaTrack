/**
 * Scrambling for the shop's data. The online service only ever holds what comes
 * out of `seal`: it cannot read it, because the secret is made from the shop
 * key, which never leaves the phones.
 *
 * Three separate things are made from the key, so learning one gives away
 * nothing about the others:
 *  - `shopId`: names the shop at the service (not secret)
 *  - `token`: proves a phone belongs to the shop, so strangers cannot add data
 *  - `cipherKey`: scrambles and unscrambles the data (never sent anywhere)
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { bytesToHex, bytesToUtf8, utf8ToBytes } from '@noble/ciphers/utils.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

export type ShopSecrets = { shopId: string; token: string; cipherKey: Uint8Array };

/** Changing this would lock everyone out, so it never changes. */
const SALT = utf8ToBytes('TindaTrack shop key, version 1');
const NONCE = 24;

const make = (plainKey: string, purpose: string, length: number) =>
  hkdf(sha256, utf8ToBytes(plainKey), SALT, utf8ToBytes(purpose), length);

/** `plainKey` is the checked key from `readShopKey`. */
export function secretsFor(plainKey: string): ShopSecrets {
  return {
    shopId: bytesToHex(make(plainKey, 'shop id', 16)),
    token: bytesToHex(make(plainKey, 'token', 32)),
    cipherKey: make(plainKey, 'cipher', 32),
  };
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Text-safe form of bytes (base64, with - and _ so it fits in a web address). */
export function toText(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += LETTERS[(chunk >> 18) & 63] + LETTERS[(chunk >> 12) & 63];
    if (i + 1 < bytes.length) out += LETTERS[(chunk >> 6) & 63];
    if (i + 2 < bytes.length) out += LETTERS[chunk & 63];
  }
  return out;
}

export function fromText(text: string): Uint8Array {
  const values = [...text].map((letter) => LETTERS.indexOf(letter));
  if (values.some((v) => v < 0) || text.length % 4 === 1) throw new Error('Damaged data');
  const bytes: number[] = [];
  for (let i = 0; i < values.length; i += 4) {
    const chunk = (values[i] << 18) | (values[i + 1] << 12) | ((values[i + 2] ?? 0) << 6) | (values[i + 3] ?? 0);
    bytes.push((chunk >> 16) & 255);
    if (i + 2 < values.length) bytes.push((chunk >> 8) & 255);
    if (i + 3 < values.length) bytes.push(chunk & 255);
  }
  return Uint8Array.from(bytes);
}

/**
 * Scrambles text. A new random start (nonce) is used every time, so the same
 * text never looks the same twice. The shop id is tied in, so a scrambled batch
 * from one shop cannot be passed off as another's.
 */
export function seal(secrets: ShopSecrets, text: string, random: (count: number) => Uint8Array): string {
  const nonce = random(NONCE);
  if (nonce.length !== NONCE) throw new Error('Not enough random bytes');
  const scrambled = xchacha20poly1305(secrets.cipherKey, nonce, utf8ToBytes(secrets.shopId)).encrypt(utf8ToBytes(text));
  const all = new Uint8Array(NONCE + scrambled.length);
  all.set(nonce);
  all.set(scrambled, NONCE);
  return toText(all);
}

/** Unscrambles. Fails for a wrong key, another shop's data, or anything that was changed. */
export function open(secrets: ShopSecrets, sealed: string): string {
  try {
    const all = fromText(sealed);
    if (all.length <= NONCE) throw new Error('short');
    const cipher = xchacha20poly1305(secrets.cipherKey, all.slice(0, NONCE), utf8ToBytes(secrets.shopId));
    return bytesToUtf8(cipher.decrypt(all.slice(NONCE)));
  } catch {
    throw new Error('Cannot read this data: wrong shop key, or the data was changed');
  }
}

export const sealJson = (secrets: ShopSecrets, value: unknown, random: (count: number) => Uint8Array) =>
  seal(secrets, JSON.stringify(value), random);

export const openJson = <T>(secrets: ShopSecrets, sealed: string): T => JSON.parse(open(secrets, sealed)) as T;
