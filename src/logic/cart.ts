/** The sale being built. It is saved as text so closing the app does not lose it. */
import { bestPrice, howText, splitTotal, type Pool } from './deals';
import { ONE, optionForAmount, optionForQuantity, optionForWay, type Line, type SellOption } from './selling';

/** How the line was chosen, so its price can be worked out again later. */
export type Kind = 'size' | 'kilos' | 'pesos';

export type CartLine = {
  key: string;
  productId: string;
  name: string;
  label: string;
  count: number;
  /** What one of these takes from stock, and what it costs the customer. */
  unitQty: number;
  priceCentavos: number;
  kind: Kind;
  /** Set when this line is priced together with others (see deals.ts). */
  pool?: Pool;
  /** Sold another way (see selling.ts); unitQty is then thousandths of it. */
  way?: string;
};

export const MAX_COUNT = 9999;

export const keyOf = (productId: string, option: SellOption) =>
  `${productId}|${option.way ? `${option.way}|` : ''}${option.baseQty}|${option.priceCentavos}`;

/** The same thing at the same price shares one line. */
export function addToCart(
  cart: CartLine[],
  productId: string,
  name: string,
  option: SellOption,
  kind: Kind = 'size',
): CartLine[] {
  const key = keyOf(productId, option);
  if (cart.some((line) => line.key === key)) {
    return cart.map((line) => (line.key === key ? { ...line, count: Math.min(MAX_COUNT, line.count + 1) } : line));
  }
  const { label, baseQty, priceCentavos, pool, way } = option;
  const line = { key, productId, name, label, count: 1, unitQty: baseQty, priceCentavos, kind, ...(pool && { pool }), ...(way && { way }) };
  return [...cart, line];
}

/** Zero or less takes the line out. */
export function setCount(cart: CartLine[], key: string, count: number): CartLine[] {
  if (count <= 0) return cart.filter((line) => line.key !== key);
  return cart.map((line) => (line.key === key ? { ...line, count: Math.min(MAX_COUNT, count) } : line));
}

export type PricedPool = { id: string; name: string; pieces: number; total: number; how: string; keys: string[] };

/**
 * The price of the whole sale. Lines of one price group are counted together
 * and their total is split back over them, so every line has a whole amount
 * and the lines add up to the total.
 */
export function priceCart(cart: CartLine[]) {
  const lines = new Map<string, number>();
  const pools: PricedPool[] = [];
  for (const line of cart) lines.set(line.key, line.priceCentavos * line.count);
  const grouped = new Map<string, CartLine[]>();
  for (const line of cart) {
    if (line.pool) grouped.set(line.pool.id, [...(grouped.get(line.pool.id) ?? []), line]);
  }
  for (const [id, mine] of grouped) {
    const pieces = mine.reduce((sum, line) => sum + line.count, 0);
    const { name, deals } = mine[0].pool!;
    const best = bestPrice(deals, pieces);
    splitTotal(best.total, mine.map((line) => line.count)).forEach((share, i) => lines.set(mine[i].key, share));
    pools.push({ id, name, pieces, total: best.total, how: howText(best.used), keys: mine.map((line) => line.key) });
  }
  const total = [...lines.values()].reduce((sum, amount) => sum + amount, 0);
  return { total, lines, pools };
}

export const cartTotal = (cart: CartLine[]) => priceCart(cart).total;

export function toSaleLines(cart: CartLine[]): (Line & { productId: string; way?: string })[] {
  const priced = priceCart(cart).lines;
  return cart.map((line) => ({
    productId: line.productId,
    label: line.label,
    count: line.count,
    baseQty: line.unitQty * line.count,
    totalCentavos: priced.get(line.key)!,
    ...(line.way && { way: line.way }),
  }));
}

/** Reads a saved sale, leaving out anything damaged. */
export function readCart(text: string | undefined): CartLine[] {
  let saved: unknown;
  try {
    saved = JSON.parse(text ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(saved)) return [];
  const whole = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
  return (saved as CartLine[]).filter(
    (line) =>
      line && typeof line.productId === 'string' && whole(line.count) && whole(line.unitQty) && whole(line.priceCentavos),
  );
}

type CurrentUnit = SellOption & { productId: string; name: string; baseUnit: 'piece' | 'gram'; anyAmount?: boolean };

/** The line at today's price, or null when it can no longer be sold that way. */
function atTodaysPrice(line: CartLine, units: CurrentUnit[]): SellOption | null {
  const all = units.filter((unit) => unit.productId === line.productId);
  if (line.way) {
    const way = all.find((unit) => unit.way === line.way);
    if (!way || (!way.anyAmount && line.unitQty !== ONE)) return null;
    return optionForWay({ label: line.way, priceCentavos: way.priceCentavos, anyAmount: !!way.anyAmount }, line.unitQty);
  }
  const sizes = all.filter((unit) => !unit.way);
  if (line.kind === 'size') {
    const same = sizes.filter((unit) => unit.baseQty === line.unitQty);
    return same.find((unit) => unit.label === line.label) ?? same[0] ?? null;
  }
  const perKilo = sizes.find((unit) => unit.baseUnit === 'gram' && unit.baseQty === 1000);
  if (!perKilo) return null;
  try {
    if (line.kind === 'pesos') return optionForAmount(sizes, perKilo, line.priceCentavos);
    const option = optionForQuantity(sizes, perKilo, line.unitQty);
    return sizes.includes(option as CurrentUnit) ? option : { ...option, label: `${line.unitQty / 1000} kilo` };
  } catch {
    return null;
  }
}

/**
 * Prices may have changed since an unfinished sale was saved. Rebuilds every
 * line from the current products and names the ones that had to be removed.
 */
export function refreshCart(cart: CartLine[], units: CurrentUnit[]): { cart: CartLine[]; removed: string[] } {
  let fresh: CartLine[] = [];
  const removed: string[] = [];
  for (const line of cart) {
    const option = atTodaysPrice(line, units);
    if (!option) {
      removed.push(line.name);
      continue;
    }
    const name = units.find((unit) => unit.productId === line.productId)!.name;
    const key = keyOf(line.productId, option);
    const same = fresh.find((other) => other.key === key);
    if (same) same.count = Math.min(MAX_COUNT, same.count + line.count);
    else {
      const { label, baseQty, priceCentavos, pool, way } = option;
      // The group or its prices may have changed, so the saved ones are never kept.
      const { pool: _old, ...rest } = line;
      fresh = [...fresh, { ...rest, key, name, label, unitQty: baseQty, priceCentavos, ...(pool && { pool }), ...(way && { way }) }];
    }
  }
  return { cart: fresh, removed };
}
type SoldLine = {
  productId: string;
  name: string;
  label: string;
  count: number;
  baseQty: number;
  totalCentavos: number;
  way?: string | null;
};

/** The lines of an undone sale, ready to be put back and corrected. */
export function fromSale(lines: SoldLine[], units: CurrentUnit[]): CartLine[] {
  return lines.map(({ productId, name, label, count, baseQty, totalCentavos, way }) => {
    const unitQty = baseQty / count;
    // A deal's share may not divide evenly: the price is worked out again anyway.
    const priceCentavos = Math.max(1, Math.round(totalCentavos / count));
    const sized = units.some((unit) => unit.productId === productId && unit.baseQty === unitQty && unit.label === label);
    const kind: Kind = sized ? 'size' : label.endsWith(' kilo') ? 'kilos' : label.startsWith('₱') ? 'pesos' : 'size';
    const key = keyOf(productId, { label, baseQty: unitQty, priceCentavos, ...(way && { way }) });
    return { key, productId, name, label, count, unitQty, priceCentavos, kind, ...(way && { way }) };
  });
}
