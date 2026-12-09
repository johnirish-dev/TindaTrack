import { describe, expect, test } from '@jest/globals';

import { periodSeries, periodTitle, series } from '../reports';

/** A Manila time on 2026-12-07. */
const at = (hour: number, day = '07') => Date.parse(`2026-12-${day}T${String(hour).padStart(2, '0')}:00:00+08:00`);

test('one point per day, ending today', () => {
  const points = series([{ at: at(1), centavos: 500 }, { at: at(23, '06'), centavos: 200 }], [{ at: at(1), centavos: 50 }], '2026-12-07', 7);
  expect(points).toHaveLength(7);
  expect(points[6]).toMatchObject({ label: 'Mon', sales: 500, profit: 50 });
  expect(points[5].sales).toBe(200);
});

test('today is split into two-hour steps, early and late sales at the ends', () => {
  const sales = [4, 9, 23].map((hour) => ({ at: at(hour), centavos: 100 }));
  const points = series([...sales, { at: at(9, '06'), centavos: 999 }], [], '2026-12-07', 1);
  expect(points.map((p) => p.sales)).toEqual([100, 100, 0, 0, 0, 0, 0, 100]);
});

describe('periods', () => {
  const sale = (day: string, hour = '12', centavos = 100) => ({ at: Date.parse(`${day}T${hour}:00:00+08:00`), centavos });

  test('a month has a point per day and stops at today', () => {
    const past = periodSeries([sale('2026-11-03')], [], { kind: 'month', year: 2026, month: 11 }, '2026-12-09');
    expect(past).toHaveLength(30);
    expect([past[0].label, past[2].sales]).toEqual(['Nov 1', 100]);
    const now = periodSeries([], [], { kind: 'month', year: 2026, month: 12 }, '2026-12-09');
    expect(now).toHaveLength(9);
  });

  test('a year has a point per month', () => {
    const points = periodSeries([sale('2026-03-30', '12', 500), sale('2026-03-02', '12', 100)], [], { kind: 'year', year: 2026 }, '2026-12-09');
    expect(points.map((p) => p.label).slice(0, 3)).toEqual(['Jan', 'Feb', 'Mar']);
    expect(points).toHaveLength(12);
    expect(points[2].sales).toBe(600);
    expect(periodSeries([], [], { kind: 'year', year: 2025 }, '2026-12-09')).toHaveLength(12);
    expect(periodSeries([], [], { kind: 'year', year: 2026 }, '2026-04-09')).toHaveLength(4);
  });

  test('one chosen day is drawn by the hour, and only that day counts', () => {
    const points = periodSeries([sale('2026-12-03', '09', 300), sale('2026-12-04', '09', 999)], [], { kind: 'day', day: '2026-12-03' }, '2026-12-09');
    expect(points).toHaveLength(8);
    expect(points[1].sales).toBe(300);
    expect(points.reduce((sum, p) => sum + p.sales, 0)).toBe(300);
  });

  test('titles', () => {
    expect(periodTitle({ kind: 'last', days: 7 })).toBe('Last 7 days');
    expect(periodTitle({ kind: 'month', year: 2026, month: 11 })).toBe('November 2026');
    expect(periodTitle({ kind: 'year', year: 2025 })).toBe('Year 2025');
    expect(periodTitle({ kind: 'day', day: '2026-12-03' })).toBe('Dec 3, 2026');
  });
});
