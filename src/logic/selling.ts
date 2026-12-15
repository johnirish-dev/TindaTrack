import type { Pool } from './deals';
import { assertWhole, divideRounded, formatPeso } from './money';

/**
 * One way of selling a product. Quantities are in the product's base unit:
 * pieces, or grams for loose goods. A box of noodles is { baseQty: 12 };
 * "₱5 oil" is { baseQty: 30, priceCentavos: 500 }.
 */
export type SellOption = {
  label: string;
  baseQty: number;
  priceCentavos: number;
  /** Set on a single piece that has deals: it is priced with the others of its group. */
  pool?: Pool;
  /** The name of another way of selling; baseQty is then thousandths of it. */
  way?: string;
};

/** Another way of selling, as saved: a price for 1 of it. */
export type Way = { label: string; priceCentavos: number; anyAmount: boolean };

export const ONE = 1000;

/** An amount such as 0.5 of another way, rounded to a peso (at least ₱1) unless it is exactly 1. */
export function optionForWay(way: Way, thousandths: number): SellOption {
  assertWhole(thousandths, 'thousandths');
  if (thousandths <= 0) throw new Error('Quantity must be more than zero');
  const priceCentavos =
    thousandths === ONE
      ? way.priceCentavos
      : Math.max(100, divideRounded(way.priceCentavos * thousandths, ONE * 100) * 100);
  const label = way.anyAmount ? `${thousandths / ONE} ${way.label}` : way.label;
  return { label, baseQty: thousandths, priceCentavos, way: way.label };
}

export type Line = { label: string; count: number; baseQty: number; totalCentavos: number };

export function lineFor(option: SellOption, count: number): Line {
  assertWhole(count, 'count');
  if (count <= 0) throw new Error('Count must be at least 1');
  return {
    label: option.label,
    count,
    baseQty: option.baseQty * count,
    totalCentavos: option.priceCentavos * count,
  };
}

/**
 * A custom weight. A size with its own price keeps that price; any other is
 * worked out from the per-kilo option and rounded to a peso (at least ₱1),
 * and never costs less than a smaller priced size.
 */
export function optionForQuantity(presets: SellOption[], perKilo: SellOption, grams: number): SellOption {
  assertWhole(grams, 'grams');
  if (grams <= 0) throw new Error('Quantity must be more than zero');
  const preset = presets.find((option) => option.baseQty === grams);
  if (preset) return preset;
  const rounded = divideRounded(perKilo.priceCentavos * grams, perKilo.baseQty * 100) * 100;
  const smaller = presets.filter((option) => option.baseQty < grams).map((option) => option.priceCentavos);
  return { label: `${grams} g`, baseQty: grams, priceCentavos: Math.max(100, rounded, ...smaller) };
}

/** A peso amount, such as "₱23 na bigas": the weight is an estimate. */
export function optionForAmount(presets: SellOption[], perKilo: SellOption, centavos: number): SellOption {
  assertWhole(centavos, 'centavos');
  if (centavos <= 0) throw new Error('Amount must be more than zero');
  const preset = presets.find((option) => option.priceCentavos === centavos);
  if (preset) return preset;
  // Less money than a priced size must not get that size's weight or more.
  const limits = presets.filter((option) => option.priceCentavos > centavos).map((option) => option.baseQty - 1);
  const grams = Math.min(divideRounded(centavos * perKilo.baseQty, perKilo.priceCentavos), ...limits);
  if (grams <= 0) throw new Error('Amount is too small');
  return { label: formatPeso(centavos), baseQty: grams, priceCentavos: centavos };
}

export function saleTotal(lines: Line[]): number {
  return lines.reduce((sum, line) => sum + line.totalCentavos, 0);
}

export function changeFor(totalCentavos: number, cashCentavos: number): number {
  if (cashCentavos < totalCentavos) throw new Error('Not enough cash');
  return cashCentavos - totalCentavos;
}

/** Profit uses the cost saved on each line when it was sold. */
export function profitOf(lines: { totalCentavos: number; costCentavos: number }[]): number {
  return lines.reduce((sum, line) => sum + line.totalCentavos - line.costCentavos, 0);
}
