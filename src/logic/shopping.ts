import { assertWhole } from './money';

export const MAX_STOCK_DAYS = 30;

export type Candidate = {
  productId: string;
  stock: number;
  /** Null for a new item without enough sales history. */
  avgPerDay: number | null;
  /** Used only while avgPerDay is null. */
  lowStockQty: number;
  /** Base units in one purchase pack, and what one pack cost last time. */
  packQty: number;
  packCostCentavos: number;
};

export type ListItem = {
  productId: string;
  packs: number;
  packQty: number;
  packCostCentavos: number;
  boughtQty: number;
};

/** Days of stock if we had this much; null means "do not buy more". */
function urgency(c: Candidate, qty: number): number | null {
  // A new item at or below its low-stock number counts as one day left.
  if (c.avgPerDay === null) return qty <= c.lowStockQty ? 1 : null;
  if (c.avgPerDay <= 0) return null;
  const days = qty / c.avgPerDay;
  return days < MAX_STOCK_DAYS ? days : null;
}

/**
 * Spends the budget one pack at a time on whatever would run out soonest,
 * until nothing affordable is under 30 days of stock.
 */
export function suggestList(candidates: Candidate[], budgetCentavos: number): ListItem[] {
  assertWhole(budgetCentavos, 'budgetCentavos');
  if (new Set(candidates.map((c) => c.productId)).size !== candidates.length) {
    throw new Error('Give one pack size per product');
  }
  const usable = candidates.filter((c) => c.packQty > 0 && c.packCostCentavos > 0);
  const list = new Map<string, ListItem>();
  let remaining = budgetCentavos;

  for (;;) {
    let best: { candidate: Candidate; days: number } | null = null;
    for (const c of usable) {
      if (c.packCostCentavos > remaining) continue;
      const planned = Math.max(0, c.stock) + (list.get(c.productId)?.packs ?? 0) * c.packQty;
      const days = urgency(c, planned);
      if (days !== null && (best === null || days < best.days)) best = { candidate: c, days };
    }
    if (!best) return [...list.values()];

    const { productId, packQty, packCostCentavos } = best.candidate;
    const item = list.get(productId) ?? { productId, packs: 0, packQty, packCostCentavos, boughtQty: 0 };
    list.set(productId, { ...item, packs: item.packs + 1 });
    remaining -= packCostCentavos;
  }
}

/** The planned cost. Compare it with the budget to show what is left over. */
export function listTotal(list: ListItem[]): number {
  return list.reduce((sum, item) => sum + item.packs * item.packCostCentavos, 0);
}

/** Adds an item or changes its quantity by hand. Zero packs removes it. */
export function setItem(list: ListItem[], item: Omit<ListItem, 'boughtQty'>): ListItem[] {
  assertWhole(item.packs, 'packs');
  assertWhole(item.packQty, 'packQty');
  if (item.packQty <= 0) throw new Error('A pack must hold at least 1');
  const existing = list.find((i) => i.productId === item.productId);
  const next = { ...item, boughtQty: existing?.boughtQty ?? 0 };
  if (item.packs <= 0) return list.filter((i) => i.productId !== item.productId);
  return existing ? list.map((i) => (i === existing ? next : i)) : [...list, next];
}

/**
 * Called when a restock is saved (or with a negative quantity when undone).
 * A product that is not on the list leaves the list unchanged.
 */
export function markBought(list: ListItem[], productId: string, qty: number): ListItem[] {
  assertWhole(qty, 'qty');
  return list.map((item) =>
    item.productId === productId ? { ...item, boughtQty: Math.max(0, item.boughtQty + qty) } : item,
  );
}

export function packsLeft(item: ListItem): number {
  return Math.max(0, Math.ceil((item.packs * item.packQty - item.boughtQty) / item.packQty));
}

export const stillToBuy = (list: ListItem[]) => list.filter((item) => packsLeft(item) > 0);
/** "Nabili na": kept so a mistake can be undone. */
export const alreadyBought = (list: ListItem[]) => list.filter((item) => packsLeft(item) === 0);
