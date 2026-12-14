/**
 * "So many for so much", such as 1 candy for ₱2 and 3 for ₱5. Items in one
 * price group are counted together, and the customer pays the cheapest total
 * the set prices allow. Pure, so it can be tested.
 */
import { formatPeso } from './money';

/** [how many pieces, price in centavos]. */
export type Deal = [count: number, centavos: number];

/** One set of prices and the pieces that share it. A product's own deal is a pool of one. */
export type Pool = { id: string; name: string; deals: Deal[] };

export type Used = { count: number; centavos: number; times: number };

/** Reads deals saved as text, leaving out anything damaged. Sorted by count. */
export function readDeals(text: string | null | undefined): Deal[] {
  let saved: unknown;
  try {
    saved = JSON.parse(text ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(saved)) return [];
  const whole = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
  return (saved as unknown[])
    .filter((deal): deal is Deal => Array.isArray(deal) && whole(deal[0]) && whole(deal[1]))
    .map((deal): Deal => [deal[0], deal[1]])
    .sort((a, b) => a[0] - b[0]);
}

/**
 * The cheapest way to make exactly `pieces`. Needs a price for 1 piece, so that
 * every number can be made. Returns the total and which prices were used.
 */
export function bestPrice(deals: Deal[], pieces: number): { total: number; used: Used[] } {
  if (!deals.some(([count]) => count === 1)) throw new Error('A price for 1 piece is needed');
  const total = new Array<number>(pieces + 1).fill(0);
  const last = new Array<number>(pieces + 1).fill(0);
  for (let n = 1; n <= pieces; n++) {
    let best = Infinity;
    deals.forEach(([count, centavos], index) => {
      // On a tie the bigger deal is kept, so it reads "3 for ₱5", not singles.
      if (count <= n && total[n - count] + centavos <= best) {
        best = total[n - count] + centavos;
        last[n] = index;
      }
    });
    total[n] = best;
  }
  const times = deals.map(() => 0);
  for (let n = pieces; n > 0; n -= deals[last[n]][0]) times[last[n]] += 1;
  const used = deals
    .map(([count, centavos], index) => ({ count, centavos, times: times[index] }))
    .filter((one) => one.times > 0)
    .sort((a, b) => b.count - a.count);
  return { total: total[pieces], used };
}

/** "2 × 3 for ₱5 + 1 × ₱2" */
export const howText = (used: Used[]) =>
  used
    .map((u) => `${u.times} × ${u.count === 1 ? formatPeso(u.centavos) : `${u.count} for ${formatPeso(u.centavos)}`}`)
    .join(' + ');

/** "₱2 · 3 for ₱5" */
export const dealText = (deals: Deal[]) =>
  deals.map(([count, centavos]) => (count === 1 ? formatPeso(centavos) : `${count} for ${formatPeso(centavos)}`)).join(' · ');

/**
 * Splits a group's total between its lines by how many pieces each took, in
 * whole centavos that add up exactly. Spare centavos go to the largest
 * remainders, earlier lines first.
 */
export function splitTotal(total: number, pieces: number[]): number[] {
  const all = pieces.reduce((sum, n) => sum + n, 0);
  if (!all) return pieces.map(() => 0);
  const shares = pieces.map((n) => Math.floor((total * n) / all));
  let spare = total - shares.reduce((sum, share) => sum + share, 0);
  const order = pieces
    .map((n, index) => ({ index, rest: (total * n) % all }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (spare <= 0) break;
    shares[index] += 1;
    spare -= 1;
  }
  return shares;
}

/** For the price list in the product form: what 1, 2, 3 … pieces cost. */
export function priceTable(deals: Deal[]): { pieces: number; total: number; how: string }[] {
  if (!deals.some(([count]) => count === 1)) return [];
  const biggest = Math.max(...deals.map(([count]) => count));
  const rows = Math.min(12, biggest * 2 + 1);
  return Array.from({ length: rows }, (_, i) => {
    const { total, used } = bestPrice(deals, i + 1);
    return { pieces: i + 1, total, how: howText(used) };
  });
}
