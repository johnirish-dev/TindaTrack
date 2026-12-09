/** Secure random bytes from the phone, for the shop key and for scrambling. */
import { getRandomBytes } from 'expo-crypto';

export const phoneRandom = (count: number): Uint8Array => getRandomBytes(count);
