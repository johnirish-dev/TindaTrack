import { SOON_DAYS } from './forecast';
import { assertWhole } from './money';

export const MAX_STOCK_DAYS = 30;

export type Candidate = {
  productId: string;
  stock: number;
  /** Null for a new item without enough sales history. */
  avgPerDay: number | null;
  /** Used only while avgPerDay is null. */
  lowStockQty: number;
  /** Base units in one purchase pack, and what one pack costs. */
  packQty: number;
  packCostCentavos: number;
  /** What one base unit has earned over its cost, from recent sales. */
  profitPerUnit: number;
};

export type ListItem = {
  productId: string;
  packs: number;
  packQty: number;
  packCostCentavos: number;
};

/** Out, or 3 days or less. New items: at their low-stock number. */
function needsBuying(c: Candidate): boolean {
  if (c.avgPerDay === null) return c.stock <= c.lowStockQty;
  return c.avgPerDay > 0 && Math.max(0, c.stock) / c.avgPerDay <= SOON_DAYS;
}

function wantsMore(c: Candidate, qty: number): boolean {
  if (c.avgPerDay === null) return qty <= c.lowStockQty;
  return qty / c.avgPerDay < MAX_STOCK_DAYS;
}

/** Profit per day; items too new to know come last. */
const earns = (c: Candidate) => (c.avgPerDay === null ? -Infinity : c.avgPerDay * c.profitPerUnit);

/**
 * Of the items that need buying, the best earners come first. Each gets one
 * pack in turn, so one item cannot take the whole budget.
 */
export function suggestList(candidates: Candidate[], budgetCentavos: number): ListItem[] {
  assertWhole(budgetCentavos, 'budgetCentavos');
  if (new Set(candidates.map((c) => c.productId)).size !== candidates.length) {
    throw new Error('Give one pack size per product');
  }
  const ranked = candidates
    .filter((c) => c.packQty > 0 && c.packCostCentavos > 0 && needsBuying(c))
    .sort((a, b) => (earns(a) === earns(b) ? a.stock - b.stock : earns(a) > earns(b) ? -1 : 1));
  const packs = new Map<string, number>();
  let remaining = budgetCentavos;

  for (let added = true; added; ) {
    added = false;
    for (const c of ranked) {
      const count = packs.get(c.productId) ?? 0;
      if (c.packCostCentavos > remaining || !wantsMore(c, Math.max(0, c.stock) + count * c.packQty)) continue;
      packs.set(c.productId, count + 1);
      remaining -= c.packCostCentavos;
      added = true;
    }
  }
  return ranked
    .filter((c) => packs.has(c.productId))
    .map(({ productId, packQty, packCostCentavos }) => ({ productId, packs: packs.get(productId)!, packQty, packCostCentavos }));
}

/** Base units still to buy for a line on the list. */
export const stillNeeded = (item: { packs: number; packQty: number; boughtQty: number }) =>
  Math.max(0, item.packs * item.packQty - item.boughtQty);

/** What an amount costs at the price of a pack. */
export const costOf = (qty: number, packQty: number, packCostCentavos: number) =>
  Math.round((qty * packCostCentavos) / packQty);
