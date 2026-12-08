import { expect, test } from '@jest/globals';

import { series } from '../reports';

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
