/**
 * All money is a whole number of centavos (₱1 = 100). Whole numbers do not
 * drift the way decimals do when added many times.
 */

export function assertWhole(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) throw new Error(`${name} must be a whole number, got ${value}`);
}

/** numerator / denominator, rounded to the nearest whole number, halves up. */
export function divideRounded(numerator: number, denominator: number): number {
  assertWhole(numerator, 'numerator');
  assertWhole(denominator, 'denominator');
  if (numerator < 0 || denominator <= 0) throw new Error('Only for zero or positive amounts');
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/** To a whole peso: .50 and up goes up, below .50 goes down. */
export function roundToPeso(centavos: number): number {
  return divideRounded(centavos, 100) * 100;
}

/** Whole amounts show no centavos: ₱20, but ₱12.50. */
export function formatPeso(centavos: number): string {
  assertWhole(centavos, 'centavos');
  const absolute = Math.abs(centavos);
  const pesos = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  const cents = absolute % 100 ? `.${String(absolute % 100).padStart(2, '0')}` : '';
  return `${centavos < 0 ? '-' : ''}₱${pesos}${cents}`;
}

/** Far above any store amount; stops a barcode typed into a money box. */
const MAX_TYPED_CENTAVOS = 100_000_000;

/** Reads what a person typed, such as "12.5" or "₱1,000". Null if unclear. */
export function parsePeso(text: string): number | null {
  // A comma is accepted only between groups of three digits.
  const match = /^₱?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const centavos = Number(match[1].replace(/,/g, '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return centavos <= MAX_TYPED_CENTAVOS ? centavos : null;
}
