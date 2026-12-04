import { expect, test } from '@jest/globals';

import { formatStock } from '../quantity';

test('shows pieces, and kilos for loose goods', () => {
  expect(formatStock(24, 'piece')).toBe('24 piraso');
  expect(formatStock(12500, 'gram')).toBe('12.5 kilo');
  expect(formatStock(240, 'gram')).toBe('0.24 kilo');
});
