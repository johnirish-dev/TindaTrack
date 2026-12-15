import { stockOnHand, type Movement } from './stock';
import { addDays, manilaDay } from './time';
import { activeEntries } from './undo';

export const WINDOW_DAYS = 14;
export const MIN_HISTORY_DAYS = 7;

export const SOON_DAYS = 3;

/**
 * Needs buying: 3 days or less, or for new items at the low-stock number. An
 * item that is only checked has no number, so its mark decides.
 */
export function runningOut(f: Forecast & { tracking?: string | null; mark?: string | null }, lowStockQty: number): boolean {
  if (f.tracking === 'check') return f.mark === 'low' || f.mark === 'out';
  if (f.enoughData) return f.daysLeft !== null && f.daysLeft <= SOON_DAYS;
  return lowStockQty > 0 && f.stock <= lowStockQty;
}

/** The store counts as open on any day with at least one sale of anything. */
export function openDays(allMovements: Movement[]): Set<string> {
  return new Set(
    activeEntries(allMovements)
      .filter((m) => m.type === 'sale')
      .map((m) => manilaDay(m.at)),
  );
}

/** Sold, or used up to make something that is sold. */
const goesOut = (m: Movement) => m.type === 'sale' || m.why === 'used';

export type Forecast = {
  stock: number;
  enoughData: boolean;
  /** Base units sold per day; null when there is not enough data. */
  avgPerDay: number | null;
  /** Null when there is not enough data or nothing is selling. */
  daysLeft: number | null;
};

/**
 * Average over the 14 days before today. Yesterday weighs 14, the day before
 * 13, and so on. Days when the store was closed, or the item had run out and
 * sold nothing, are skipped so they do not look like "no demand".
 */
export function forecast(movements: Movement[], open: Set<string>, now: number): Forecast {
  const active = activeEntries(movements).map((m) => ({ ...m, day: manilaDay(m.at) }));
  const stock = stockOnHand(movements);
  const today = manilaDay(now);
  const firstDay = active.reduce((first, m) => (m.day < first ? m.day : first), today);

  // The weighted sums over the 14 days before the given day.
  function window(before: string) {
    let weighted = 0;
    let weights = 0;
    for (let daysAgo = 1; daysAgo <= WINDOW_DAYS; daysAgo++) {
      const day = addDays(before, -daysAgo);
      if (day < firstDay || !open.has(day)) continue;
      const opening = active.reduce((sum, m) => (m.day < day ? sum + m.qty : sum), 0);
      const sold = active.reduce((sum, m) => (m.day === day && goesOut(m) ? sum - m.qty : sum), 0);
      if (opening <= 0 && sold <= 0) continue;
      const weight = WINDOW_DAYS + 1 - daysAgo;
      weighted += weight * sold;
      weights += weight;
    }
    return { weighted, weights };
  }

  let { weighted, weights } = window(today);
  // Sold out for the whole window: keep the rate from when it last sold.
  if (weights === 0 && stock <= 0) {
    const lastSold = active.reduce((last, m) => (goesOut(m) && m.day > last ? m.day : last), '');
    if (lastSold) ({ weighted, weights } = window(addDays(lastSold, 1)));
  }

  const enoughData = firstDay <= addDays(today, -MIN_HISTORY_DAYS) && weights > 0;
  const avgPerDay = enoughData ? weighted / weights : null;
  let daysLeft: number | null = null;
  if (avgPerDay !== null && avgPerDay > 0) daysLeft = Math.max(0, stock) / avgPerDay;
  return { stock, enoughData, avgPerDay, daysLeft };
}
