import { expect, test } from '@jest/globals';

import { needsNewPrice } from '../restock';

test('asks for a new price only when profit falls under 10%', () => {
  // 12 pieces cost ₱150, so a piece costs ₱12.50.
  expect(needsNewPrice(1500, 15000, 12, 1)).toBe(false); // 20% profit
  expect(needsNewPrice(1375, 15000, 12, 1)).toBe(false); // exactly 10%
  expect(needsNewPrice(1374, 15000, 12, 1)).toBe(true);
  expect(needsNewPrice(1200, 15000, 12, 1)).toBe(true); // below cost
  // A box of 12 sold at ₱170 against ₱150 cost.
  expect(needsNewPrice(17000, 15000, 12, 12)).toBe(false);
});
