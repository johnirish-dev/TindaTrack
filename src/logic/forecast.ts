import { stockOnHand, type Movement } from './stock';
import { addDays, manilaDay } from './time';
import { activeEntries } from './undo';

export const WINDOW_DAYS = 14;
export const MIN_HISTORY_DAYS = 7;

/** The store counts as open on any day with at least one sale of anything. */
export function openDays(allMovements: Movement[]): Set<string> {
  return new Set(
    activeEntries(allMovements)
      .filter((m) => m.type === 'sale')
      .map((m) => manilaDay(m.at)),
  );
}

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

  let weighted = 0;
  let weights = 0;
  for (let daysAgo = 1; daysAgo <= WINDOW_DAYS; daysAgo++) {
    const day = addDays(today, -daysAgo);
    if (day < firstDay || !open.has(day)) continue;
    const opening = active.reduce((sum, m) => (m.day < day ? sum + m.qty : sum), 0);
    const sold = active.reduce((sum, m) => (m.day === day && m.type === 'sale' ? sum - m.qty : sum), 0);
    if (opening <= 0 && sold <= 0) continue;
    const weight = WINDOW_DAYS + 1 - daysAgo;
    weighted += weight * sold;
    weights += weight;
  }

  const enoughData = firstDay <= addDays(today, -MIN_HISTORY_DAYS) && weights > 0;
  const avgPerDay = enoughData ? weighted / weights : null;
  let daysLeft: number | null = null;
  if (avgPerDay !== null && avgPerDay > 0) daysLeft = Math.max(0, stock) / avgPerDay;
  return { stock, enoughData, avgPerDay, daysLeft };
}
