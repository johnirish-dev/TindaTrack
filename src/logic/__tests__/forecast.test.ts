import { describe, expect, test } from '@jest/globals';

import { forecast, openDays } from '../forecast';
import type { Movement, MovementType } from '../stock';
import { addDays } from '../time';

const TODAY = '2026-12-15';
const NOW = Date.parse(`${TODAY}T10:00:00+08:00`);

let next = 0;
function move(daysAgo: number, type: MovementType, qty: number): Movement {
  next += 1;
  const at = Date.parse(`${addDays(TODAY, -daysAgo)}T09:00:00+08:00`) + next;
  return { id: `m${next}`, at, type, qty, paidCentavos: type === 'restock' ? 100 : undefined };
}

describe('forecast', () => {
  test('steady sales give a steady average and days left', () => {
    const history = [move(15, 'restock', 100)];
    for (let d = 14; d >= 1; d--) history.push(move(d, 'sale', -4));
    const result = forecast(history, openDays(history), NOW);
    expect(result.avgPerDay).toBe(4);
    expect(result.stock).toBe(44);
    expect(result.daysLeft).toBe(11);
  });

  test('recent days weigh more', () => {
    const history = [move(15, 'restock', 100), move(8, 'sale', -2), move(1, 'sale', -8)];
    const open = new Set([addDays(TODAY, -8), addDays(TODAY, -1)]);
    // weights 7 and 14: (7*2 + 14*8) / 21
    expect(forecast(history, open, NOW).avgPerDay).toBe(6);
  });

  test('sold-out days do not look like no demand', () => {
    const history = [move(14, 'restock', 20), move(13, 'sale', -10), move(12, 'sale', -10)];
    const open = new Set(Array.from({ length: 14 }, (_, i) => addDays(TODAY, -(i + 1))));
    const result = forecast(history, open, NOW);
    expect(result.avgPerDay).toBeCloseTo((2 * 10 + 3 * 10) / 5);
    expect(result.daysLeft).toBe(0);
  });

  test('sold out for over 14 days still shows as out, at its old rate', () => {
    const history = [move(30, 'restock', 20), move(28, 'sale', -10), move(27, 'sale', -10)];
    const open = new Set(Array.from({ length: 30 }, (_, i) => addDays(TODAY, -(i + 1))));
    const result = forecast(history, open, NOW);
    expect(result).toMatchObject({ enoughData: true, daysLeft: 0 });
    expect(result.avgPerDay).toBeGreaterThan(0);
  });

  test('under 7 days of history is not enough data', () => {
    const history = [move(6, 'restock', 20), move(5, 'sale', -3)];
    expect(forecast(history, openDays(history), NOW)).toMatchObject({ enoughData: false, avgPerDay: null, daysLeft: null });
  });

  test('no open days does not divide by zero', () => {
    const history = [move(10, 'restock', 20)];
    expect(forecast(history, new Set(), NOW)).toMatchObject({ enoughData: false, daysLeft: null });
  });

  test('stock that is not selling has no days-left number', () => {
    const history = [move(10, 'restock', 20)];
    const result = forecast(history, new Set([addDays(TODAY, -1)]), NOW);
    expect(result).toMatchObject({ avgPerDay: 0, daysLeft: null });
  });
});

test('water used to make ice counts as going out', () => {
  const movements: Movement[] = [
    move(8, 'restock', 20),
    ...[1, 2, 3, 4, 5, 6, 7].map((day) => ({ ...move(day, 'household', -2), why: 'used' })),
  ];
  const open = new Set([1, 2, 3, 4, 5, 6, 7].map((day) => addDays(TODAY, -day)));
  expect(forecast(movements, open, NOW).avgPerDay).toBe(2);
  expect(forecast(movements, open, NOW).daysLeft).toBe(3);
});
