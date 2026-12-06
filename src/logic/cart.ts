/** The sale being built. It is saved as text so closing the app does not lose it. */
import { optionForAmount, optionForQuantity, type Line, type SellOption } from './selling';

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
};

export const MAX_COUNT = 9999;

export const keyOf = (productId: string, option: SellOption) => `${productId}|${option.baseQty}|${option.priceCentavos}`;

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
  const { label, baseQty, priceCentavos } = option;
  return [...cart, { key, productId, name, label, count: 1, unitQty: baseQty, priceCentavos, kind }];
}

/** Zero or less takes the line out. */
export function setCount(cart: CartLine[], key: string, count: number): CartLine[] {
  if (count <= 0) return cart.filter((line) => line.key !== key);
  return cart.map((line) => (line.key === key ? { ...line, count: Math.min(MAX_COUNT, count) } : line));
}

export const cartTotal = (cart: CartLine[]) => cart.reduce((sum, line) => sum + line.priceCentavos * line.count, 0);

export const toSaleLines = (cart: CartLine[]): (Line & { productId: string })[] =>
  cart.map((line) => ({
    productId: line.productId,
    label: line.label,
    count: line.count,
    baseQty: line.unitQty * line.count,
    totalCentavos: line.priceCentavos * line.count,
  }));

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

type CurrentUnit = SellOption & { productId: string; name: string; baseUnit: 'piece' | 'gram' };

/** The line at today's price, or null when it can no longer be sold that way. */
function atTodaysPrice(line: CartLine, units: CurrentUnit[]): SellOption | null {
  const sizes = units.filter((unit) => unit.productId === line.productId);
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
      const { label, baseQty, priceCentavos } = option;
      fresh = [...fresh, { ...line, key, name, label, unitQty: baseQty, priceCentavos }];
    }
  }
  return { cart: fresh, removed };
}
type SoldLine = { productId: string; name: string; label: string; count: number; baseQty: number; totalCentavos: number };

/** The lines of an undone sale, ready to be put back and corrected. */
export function fromSale(lines: SoldLine[], units: CurrentUnit[]): CartLine[] {
  return lines.map(({ productId, name, label, count, baseQty, totalCentavos }) => {
    const unitQty = baseQty / count;
    const priceCentavos = totalCentavos / count;
    const sized = units.some((unit) => unit.productId === productId && unit.baseQty === unitQty && unit.label === label);
    const kind: Kind = sized ? 'size' : label.endsWith(' kilo') ? 'kilos' : label.startsWith('₱') ? 'pesos' : 'size';
    const key = keyOf(productId, { label, baseQty: unitQty, priceCentavos });
    return { key, productId, name, label, count, unitQty, priceCentavos, kind };
  });
}
