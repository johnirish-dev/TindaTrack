/**
 * The shop key: what a family member types or scans to join the shop. It looks
 * like "K7QMX-4TRPD-9WH2B-3NFVA". Everything private is made from it, so only
 * people who have it can read the shop's data.
 *
 * 19 letters and digits chosen at random (95 bits) and one check character, so
 * a mistyped key is caught on the phone instead of joining nothing.
 */

/** Digits and capitals without I, L, O and U, which are mixed up with 1, 0 and V. */
const SYMBOLS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DATA = 19;
const MODULUS = 31;

/** A mistyped letter that looks like another is read as that one. */
const LOOKALIKE: Record<string, string> = { O: '0', I: '1', L: '1' };

function checkOf(data: string): string {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += SYMBOLS.indexOf(data[i]) * (i + 1);
  return SYMBOLS[sum % MODULUS];
}

const grouped = (text: string) => text.match(/.{1,5}/g)!.join('-');

/** A new key. `random` must give truly random bytes (the phone's secure source). */
export function newShopKey(random: (count: number) => Uint8Array): string {
  const bytes = random(DATA);
  if (bytes.length !== DATA) throw new Error('Not enough random bytes');
  // 256 is a multiple of 32, so every symbol is equally likely.
  const data = Array.from(bytes, (byte) => SYMBOLS[byte % 32]).join('');
  return grouped(data + checkOf(data));
}

/** The plain form of a typed key: capitals, no spaces or dashes. Returns null if it is not a valid key. */
export function readShopKey(typed: string): string | null {
  const plain = typed
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[OIL]/g, (letter) => LOOKALIKE[letter]);
  if (plain.length !== DATA + 1 || [...plain].some((symbol) => !SYMBOLS.includes(symbol))) return null;
  return checkOf(plain.slice(0, DATA)) === plain[DATA] ? plain : null;
}

/** The key as shown to people. */
export const showShopKey = (plain: string) => grouped(plain);
