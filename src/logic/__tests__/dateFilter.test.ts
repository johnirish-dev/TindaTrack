import { describe, expect, test } from '@jest/globals';

import { inDateFilter, monthCells, weekStart } from '../dateFilter';

describe('date filters', () => {
  // 2026-12-09 is a Wednesday.
  const today = '2026-12-09';

  test('weeks start on Monday', () => {
    expect(weekStart('2026-12-09')).toBe('2026-12-07');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
  });

  test('this week, last week, this month and last month', () => {
    const week = inDateFilter('week', today, null);
    expect([week('2026-12-06'), week('2026-12-07'), week('2026-12-09')]).toEqual([false, true, true]);
    const last = inDateFilter('lastWeek', today, null);
    expect([last('2026-11-30'), last('2026-12-06'), last('2026-11-29'), last('2026-12-07')]).toEqual([true, true, false, false]);
    expect(inDateFilter('month', today, null)('2026-12-01')).toBe(true);
    expect(inDateFilter('month', today, null)('2026-11-30')).toBe(false);
    expect(inDateFilter('lastMonth', today, null)('2026-11-30')).toBe(true);
    expect(inDateFilter('lastMonth', '2026-01-15', null)('2025-12-31')).toBe(true);
  });

  test('a picked day and all time', () => {
    expect(inDateFilter('day', today, '2026-12-03')('2026-12-03')).toBe(true);
    expect(inDateFilter('day', today, '2026-12-03')('2026-12-04')).toBe(false);
    expect(inDateFilter('all', today, null)('2000-01-01')).toBe(true);
  });

  test('a month grid starts under the right weekday', () => {
    const cells = monthCells(2026, 12);
    expect(cells.slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(cells.filter(Boolean)).toHaveLength(31);
    expect(monthCells(2026, 2).filter(Boolean)).toHaveLength(28);
  });
});
