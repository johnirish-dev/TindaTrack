import { expect, test } from '@jest/globals';

import { agoText } from '../ago';

test('says how long ago in plain words', () => {
  const now = 10_000_000_000;
  const min = 60_000;
  expect(agoText(now - 20_000, now)).toBe('just now');
  expect(agoText(now - min, now)).toBe('1 minute ago');
  expect(agoText(now - 5 * min, now)).toBe('5 minutes ago');
  expect(agoText(now - 60 * min, now)).toBe('1 hour ago');
  expect(agoText(now - 150 * min, now)).toBe('2 hours ago');
  expect(agoText(now - 30 * 60 * min, now)).toBe('yesterday');
  expect(agoText(now - 72 * 60 * min, now)).toBe('3 days ago');
  expect(agoText(now + 5000, now)).toBe('just now');
});
