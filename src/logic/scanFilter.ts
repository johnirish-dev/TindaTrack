export const REPEAT_WINDOW_MS = 1500;

/**
 * The camera reports the same barcode many times a second. A code is accepted
 * once, then ignored until it has been out of view for the whole window, so
 * holding an item in front of the camera does not count it twice.
 */
export function createScanFilter(windowMs: number = REPEAT_WINDOW_MS) {
  const lastSeen = new Map<string, number>();

  return function accept(code: string, now: number): boolean {
    const previous = lastSeen.get(code);
    lastSeen.set(code, now);
    return previous === undefined || now - previous >= windowMs;
  };
}
