import { assertWhole, divideRounded } from './money';

export const PROFIT_PERCENTS = [10, 20, 30] as const;

/**
 * Cost plus a percentage, rounded to a whole peso (.50 and up goes up),
 * never less than ₱1.
 * Example: 12 pieces cost ₱150; one piece plus 20% is ₱15.
 */
export function suggestedPrice(
  paidCentavos: number,
  paidForQty: number,
  sellingQty: number,
  percent: number,
): number {
  assertWhole(percent, 'percent');
  const pesos = divideRounded(paidCentavos * sellingQty * (100 + percent), paidForQty * 100 * 100);
  return Math.max(1, pesos) * 100;
}

/** Rounding down can put a cheap item under its cost, so the app warns. */
export function isBelowCost(
  priceCentavos: number,
  paidCentavos: number,
  paidForQty: number,
  sellingQty: number,
): boolean {
  return priceCentavos * paidForQty < paidCentavos * sellingQty;
}
