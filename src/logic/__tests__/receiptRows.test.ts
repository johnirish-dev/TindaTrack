import { describe, expect, test } from '@jest/globals';

import { receiptRows, type Box } from '../receiptRows';

const line = (text: string, x: number, y: number, height = 20) => ({
  text,
  boundingBox: { x, y, width: 100, height } as Partial<Box>,
});

describe('rows of a receipt', () => {
  test('a name and its price on one row are joined, left to right', () => {
    const read = {
      blocks: [
        { lines: [line('Coke Mismo 12s', 10, 100), line('Sugar 1/4', 10, 130)] },
        { lines: [line('180.00', 400, 103), line('22.00', 400, 128)] },
      ],
    };
    expect(receiptRows(read)).toEqual(['Coke Mismo 12s   180.00', 'Sugar 1/4   22.00']);
  });

  test('a slightly tilted row stays one row', () => {
    const read = { blocks: [{ lines: [line('a', 0, 100), line('b', 150, 107), line('c', 300, 114)] }] };
    expect(receiptRows(read)).toEqual(['a   b   c']);
  });

  test('text without a place is kept at the end, and nothing gives no rows', () => {
    const read = { blocks: [{ lines: [{ text: 'lost', boundingBox: {} }, line('top', 0, 0)] }] };
    expect(receiptRows(read)).toEqual(['top', 'lost']);
    expect(receiptRows({ blocks: [] })).toEqual([]);
  });
});
