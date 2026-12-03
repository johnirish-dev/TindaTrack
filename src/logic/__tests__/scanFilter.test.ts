import { describe, expect, test } from '@jest/globals';

import { createScanFilter, looksValid } from '../scanFilter';

const EAN13 = '4006381333931';
const UPCA = '036000291452';

describe('looksValid', () => {
  test.each([
    ['ean13', EAN13, '4006381333932'],
    ['ean8', '96385074', '96385075'],
    ['upc_a', UPCA, '036000291453'],
    ['upc_e', '04252614', '04252615'],
  ])('checks the %s check digit', (type, good, bad) => {
    expect(looksValid(good, type)).toBe(true);
    expect(looksValid(bad, type)).toBe(false);
  });

  test('rejects a number of the wrong length', () => {
    expect(looksValid('40063813', 'ean13')).toBe(false);
  });

  test('accepts any non-empty Code 128', () => {
    expect(looksValid('ABC-123', 'code128')).toBe(true);
    expect(looksValid('', 'code128')).toBe(false);
  });
});

describe('createScanFilter', () => {
  test('needs two identical reads, then never adds the code again', () => {
    const filter = createScanFilter();
    expect(filter.fromCamera(EAN13, 'ean13', 0)).toBe(false);
    expect(filter.fromCamera(EAN13, 'ean13', 100)).toBe(true);
    expect(filter.fromCamera(EAN13, 'ean13', 200)).toBe(false);
    // Seen again long after, for example once the camera has refocused.
    expect(filter.fromCamera(EAN13, 'ean13', 9000)).toBe(false);
    expect(filter.fromCamera(EAN13, 'ean13', 9100)).toBe(false);
    expect(filter.fromScanner(EAN13)).toBe(false);
  });

  test('still adds a different item', () => {
    const filter = createScanFilter();
    filter.fromScanner(EAN13);
    expect(filter.fromCamera(UPCA, 'upc_a', 0)).toBe(false);
    expect(filter.fromCamera(UPCA, 'upc_a', 100)).toBe(true);
  });

  test('a different or late read breaks the row', () => {
    const filter = createScanFilter();
    filter.fromCamera(EAN13, 'ean13', 0);
    filter.fromCamera(UPCA, 'upc_a', 100);
    expect(filter.fromCamera(EAN13, 'ean13', 200)).toBe(false);
    expect(filter.fromCamera(EAN13, 'ean13', 5000)).toBe(false);
    expect(filter.fromCamera(EAN13, 'ean13', 5100)).toBe(true);
  });

  test('reset allows the code again', () => {
    const filter = createScanFilter();
    filter.fromScanner(EAN13);
    filter.reset();
    expect(filter.fromScanner(EAN13)).toBe(true);
  });
});
