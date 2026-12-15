/**
 * Turns what a person typed into a product that can be saved. Loose goods are
 * typed in kilos and kept in grams, so nobody has to think in grams.
 */
import type { NewProduct } from '../db/store';
import { normalizeBarcode } from './barcode';
import type { Deal } from './deals';
import { divideRounded, parsePeso } from './money';

export type BaseUnit = 'piece' | 'gram';

export type SizeRow = {
  /** Only for sizes that are already saved. */
  id?: string;
  label: string;
  /** Pieces, or kilos for loose goods. */
  qty: string;
  price: string;
  barcode: string;
  otherBarcodes?: string[];
  isPurchase?: boolean;
  quickButton?: boolean;
};

export type ProductForm = {
  /** Unset means it is bought. */
  source?: 'grown' | 'made';
  name: string;
  category: string;
  baseUnit: BaseUnit;
  /** "I paid this much for this many (or this many kilos)". */
  paid: string;
  paidFor: string;
  /** Stock already on the shelf; new products only. */
  stock: string;
  lowStock: string;
  sizes: SizeRow[];
  /** The price group: '' for none, 'new', or a saved group's id. */
  group: string;
  groupName: string;
  /** "So many for one price", besides the price of one piece. */
  deals: DealRow[];
  /** The product's own unnamed group, when it has one. */
  ownGroupId?: string;
  /** Saved with deals or in a group, so emptying them must take that away. */
  hadPricing?: boolean;
  /** Other ways of selling, such as by the kilo or by the glass. */
  ways: WayRow[];
  /** Keep no stock number, only marks. Always so when there are other ways. */
  check: boolean;
  hadCheck?: boolean;
};

export type WayRow = { id?: string; name: string; price: string; cost: string; anyAmount: boolean };

export const emptyWay = (): WayRow => ({ name: '', price: '', cost: '', anyAmount: false });

export type DealRow = { count: string; price: string };

export const emptySize = (label = '', qty = ''): SizeRow => ({ label, qty, price: '', barcode: '' });

export const emptyForm = (baseUnit: BaseUnit = 'piece'): ProductForm => ({
  name: '',
  category: '',
  baseUnit,
  paid: '',
  paidFor: '',
  stock: '',
  lowStock: '',
  sizes: [baseUnit === 'piece' ? emptySize('piece', '1') : emptySize('1 kilo', '1')],
  group: '',
  groupName: '',
  deals: [],
  ways: [],
  check: false,
});

/** "24" pieces, or "0.25" or "1/4" kilo as grams. Null if unclear. */
export function parseQty(text: string, baseUnit: BaseUnit): number | null {
  const typed = text.trim();
  if (baseUnit === 'piece') return /^\d{1,7}$/.test(typed) ? Number(typed) : null;
  const fraction = /^(\d)\/(\d)$/.exec(typed);
  if (fraction) return Number(fraction[2]) ? Math.round((Number(fraction[1]) * 1000) / Number(fraction[2])) : null;
  return /^(\d{1,4}(\.\d{0,3})?|\.\d{1,3})$/.test(typed) ? Math.round(Number(typed) * 1000) : null;
}

export const qtyText = (qty: number, baseUnit: BaseUnit) => String(baseUnit === 'piece' ? qty : qty / 1000);

export const pesoText = (centavos: number) => (centavos % 100 ? (centavos / 100).toFixed(2) : String(centavos / 100));

/** The cost the form knows: typed by the person, or null. */
export function typedCost(form: ProductForm): { paidCentavos: number; forQty: number } | null {
  const paidCentavos = parsePeso(form.paid);
  const forQty = parseQty(form.paidFor, form.baseUnit);
  return paidCentavos && forQty ? { paidCentavos, forQty } : null;
}

/** More kilos than this is probably grams typed by mistake. */
const MANY_GRAMS = 100_000;

/** A question to ask before saving, or null when nothing looks odd. */
export function oddAmount(product: NewProduct): string | null {
  if (product.baseUnit !== 'gram') return null;
  const amounts = [...product.units.map((unit) => unit.baseQty), product.opening?.qty ?? 0, product.lowStockQty];
  const most = Math.max(...amounts);
  return most > MANY_GRAMS ? `You entered ${most / 1000} kilos. Is that right?` : null;
}

/** The deal rows as numbers. Throws for a row that is half filled or unclear. */
export function typedDeals(rows: DealRow[]): Deal[] {
  const deals = rows
    .filter((row) => row.count.trim() || row.price.trim())
    .map((row): Deal => {
      const count = parseQty(row.count, 'piece');
      const price = parsePeso(row.price);
      if (!count || count < 2 || !price) throw new Error('For each deal, enter how many (2 or more) and the price');
      return [count, price];
    })
    .sort((a, b) => a[0] - b[0]);
  if (new Set(deals.map(([count]) => count)).size !== deals.length) throw new Error('Two deals are for the same number of pieces');
  return deals;
}

/** What to do with the product's price group, from the form. */
function pricingOf(form: ProductForm, units: NewProduct['units']): NewProduct['pricing'] {
  const removed = form.hadPricing ? null : undefined;
  if (form.baseUnit !== 'piece') return removed;
  const extras = typedDeals(form.deals);
  if (!form.group && !extras.length) return removed;
  const single = units.find((unit) => unit.isSale && unit.baseQty === 1);
  if (!single?.priceCentavos) throw new Error('Set the price for 1 piece first');
  const name = form.group ? form.groupName.trim() : '';
  if (form.group === 'new' && !name) throw new Error('Name the price group');
  const groupId = form.group === 'new' ? undefined : form.group || form.ownGroupId;
  return { groupId, name, deals: [[1, single.priceCentavos], ...extras] };
}

/** The other ways, as units. A name must not repeat a size or another way. */
function wayUnits(rows: WayRow[], taken: Set<string>): NewProduct['units'] {
  return rows
    .filter((way) => way.id || way.name.trim() || way.price.trim() || way.cost.trim())
    .map((way) => {
      const label = way.name.trim();
      if (!label) throw new Error('Name each other way of selling, such as kilo');
      if (taken.has(label.toLowerCase())) throw new Error(`"${label}" is listed twice`);
      taken.add(label.toLowerCase());
      const priceCentavos = parsePeso(way.price);
      if (!priceCentavos) throw new Error(`Enter the price for 1 ${label}`);
      const costCentavos = way.cost.trim() ? parsePeso(way.cost) : null;
      if (way.cost.trim() && !costCentavos) throw new Error(`The cost of 1 ${label} is not valid`);
      return {
        id: way.id,
        label,
        baseQty: 1,
        priceCentavos,
        isSale: true,
        isPurchase: false,
        quickButton: false,
        barcodes: [],
        separate: true,
        costCentavos,
        anyAmount: way.anyAmount,
      };
    });
}

/** Throws a short message for the first thing that is missing or unclear. */
export function toProduct(form: ProductForm): NewProduct {
  const name = form.name.trim();
  if (!name) throw new Error('Enter a name');
  if (form.paid.trim() || form.paidFor.trim()) {
    if (!typedCost(form)) throw new Error('Fill in both the amount paid and how many, or clear both');
  }

  const labels = new Set<string>();
  const barcodes = new Set<string>();
  const units = form.sizes.map((size) => {
    const label = size.label.trim();
    if (!label) throw new Error('A size has no name');
    if (labels.has(label.toLowerCase())) throw new Error(`The size "${label}" is listed twice`);
    labels.add(label.toLowerCase());

    const baseQty = parseQty(size.qty, form.baseUnit);
    if (!baseQty) throw new Error(`Enter the amount for "${label}"`);

    const priceCentavos = size.price.trim() ? parsePeso(size.price) : undefined;
    if (priceCentavos === null || priceCentavos === 0) throw new Error(`The price of "${label}" is not valid`);

    const codes = [size.barcode.trim(), ...(size.otherBarcodes ?? [])].filter(Boolean);
    // The same barcode can be written with or without a leading zero.
    for (const code of codes.map(normalizeBarcode)) {
      if (barcodes.has(code)) throw new Error('The same barcode is on two sizes');
      barcodes.add(code);
    }

    const sold = priceCentavos !== undefined;
    return {
      id: size.id,
      label,
      baseQty,
      priceCentavos,
      // A size with no price is only for buying, such as a sack.
      isSale: sold,
      isPurchase: !sold || (size.isPurchase ?? (form.baseUnit === 'piece' && baseQty > 1)),
      quickButton: size.quickButton ?? form.baseUnit === 'gram',
      barcodes: codes,
    };
  });
  if (!units.some((unit) => unit.isSale)) throw new Error('Enter at least one price');
  // Custom amounts are worked out from the price of one kilo.
  if (form.baseUnit === 'gram' && !units.some((unit) => unit.isSale && unit.baseQty === 1000)) {
    throw new Error('Enter the price for 1 kilo');
  }

  const amount = (text: string, what: string) => {
    if (!text.trim()) return undefined;
    const qty = parseQty(text, form.baseUnit);
    if (qty === null) throw new Error(`${what} is not valid`);
    return qty;
  };
  const stock = amount(form.stock, 'Stock now');
  const cost = typedCost(form);

  const ways = wayUnits(form.ways, labels);
  // The app cannot tell how much stock another way takes, so no number is kept.
  const check = form.check || ways.length > 0;

  return {
    // With stock, the cost goes in with it; without, it is kept on its own.
    cost: stock ? undefined : (cost ?? undefined),
    source: form.source,
    name,
    category: form.category.trim() || 'Other',
    baseUnit: form.baseUnit,
    lowStockQty: amount(form.lowStock, 'Low stock amount') ?? 0,
    units: [...units, ...ways],
    tracking: check ? 'check' : form.hadCheck ? null : undefined,
    pricing: pricingOf(form, units),
    opening: stock
      ? { qty: stock, paidCentavos: cost ? divideRounded(cost.paidCentavos * stock, cost.forQty) : undefined }
      : undefined,
  };
}
