import { describe, expect, test } from '@jest/globals';

import { normalizeBarcode } from '../barcode';
import { divideRounded, formatPeso, parsePeso, roundToPeso } from '../money';
import { isBelowCost, suggestedPrice } from '../pricing';
import { changeFor, lineFor, optionForAmount, optionForQuantity, profitOf, saleTotal } from '../selling';
import { addDays, manilaDay } from '../time';

describe('money', () => {
  test('rounds to a peso only up from .50', () => {
    expect(roundToPeso(1349)).toBe(1300);
    expect(roundToPeso(1350)).toBe(1400);
    expect(divideRounded(10, 4)).toBe(3);
  });

  test('formats and reads pesos', () => {
    expect(formatPeso(123450)).toBe('₱1,234.50');
    expect(formatPeso(-500)).toBe('-₱5.00');
    expect(parsePeso('₱1,000')).toBe(100000);
    expect(parsePeso('12.5')).toBe(1250);
    expect(parsePeso('12.555')).toBeNull();
    expect(parsePeso('')).toBeNull();
  });

  test('refuses part-centavos', () => {
    expect(() => formatPeso(1.5)).toThrow();
  });
});

describe('Philippine days', () => {
  test('a new day starts at 4:00 PM UTC', () => {
    expect(manilaDay(Date.parse('2026-12-03T15:59:59Z'))).toBe('2026-12-03');
    expect(manilaDay(Date.parse('2026-12-03T16:00:00Z'))).toBe('2026-12-04');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('selling price from a percentage', () => {
  test('12 for ₱150 plus 10, 20 or 30 percent', () => {
    expect([10, 20, 30].map((p) => suggestedPrice(15000, 12, 1, p))).toEqual([1400, 1500, 1600]);
  });

  test('warns when rounding down goes below cost', () => {
    const price = suggestedPrice(130, 1, 1, 10);
    expect(price).toBe(100);
    expect(isBelowCost(price, 130, 1, 1)).toBe(true);
    expect(isBelowCost(1500, 15000, 12, 1)).toBe(false);
  });
});

describe('units and loose goods', () => {
  const kilo = { label: '1 kilo', baseQty: 1000, priceCentavos: 5500 };
  const quarter = { label: '1/4', baseQty: 250, priceCentavos: 1500 };

  test('a box and a piece both count in pieces', () => {
    expect(lineFor({ label: 'box', baseQty: 12, priceCentavos: 17000 }, 2).baseQty).toBe(24);
  });

  test('a priced size keeps its own price', () => {
    expect(optionForQuantity([quarter, kilo], kilo, 250).priceCentavos).toBe(1500);
  });

  test('a custom weight comes from the kilo price, to a peso', () => {
    expect(optionForQuantity([quarter], kilo, 300).priceCentavos).toBe(1700);
  });

  test('a peso amount uses its preset, or estimates the weight', () => {
    const five = { label: '₱5', baseQty: 30, priceCentavos: 500 };
    const oilKilo = { label: '1 kilo', baseQty: 1000, priceCentavos: 17000 };
    expect(optionForAmount([five], oilKilo, 500).baseQty).toBe(30);
    expect(optionForAmount([five], kilo, 2300).baseQty).toBe(418);
  });

  test('total, change and profit', () => {
    const lines = [lineFor(quarter, 2), lineFor(kilo, 1)];
    expect(saleTotal(lines)).toBe(8500);
    expect(changeFor(8500, 10000)).toBe(1500);
    expect(() => changeFor(8500, 8000)).toThrow();
    expect(profitOf([{ totalCentavos: 1500, costCentavos: 1250 }])).toBe(250);
  });
});

test('UPC-A and its 13-digit form are the same barcode', () => {
  expect(normalizeBarcode('036000291452')).toBe('0036000291452');
  expect(normalizeBarcode('0036000291452')).toBe('0036000291452');
  expect(normalizeBarcode('ABC-1')).toBe('ABC-1');
});
