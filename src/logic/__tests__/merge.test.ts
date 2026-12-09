import { describe, expect, test } from '@jest/globals';

import { earlierUndo, ERASED, ERASED_NAME, mergeRow, type Row } from '../merge';

const product = (name: string, updatedAt: number, deletedAt: number | null = null): Row => ({ id: 'p', name, updatedAt, deletedAt });

describe('merging one record', () => {
  test('the newer edit wins, whichever way round they meet', () => {
    const a = product('Egg', 10);
    const b = product('Eggs', 20);
    expect(mergeRow(a, b)).toEqual(mergeRow(b, a));
    expect(mergeRow(a, b).name).toBe('Eggs');
  });

  test('two edits at the same moment still give one answer', () => {
    const a = product('Egg', 10);
    const b = product('Eggs', 10);
    expect(mergeRow(a, b)).toEqual(mergeRow(b, a));
  });

  test('a deleted record stays deleted even if edited later', () => {
    const removed = product('Egg', 10, 10);
    const edited = product('Egg 6pcs', 99);
    expect(mergeRow(removed, edited)).toMatchObject({ name: 'Egg 6pcs', deletedAt: 10, updatedAt: 99 });
    expect(mergeRow(edited, removed)).toEqual(mergeRow(removed, edited));
  });

  test('an undone sale stays undone, with the first reason', () => {
    const sale = (voidedAt: number | null, voidReason: string | null, updatedAt: number): Row => ({ id: 's', voidedAt, voidReason, updatedAt });
    const merged = mergeRow(sale(5, 'Wrong item', 5), sale(null, null, 9));
    expect(merged).toMatchObject({ voidedAt: 5, voidReason: 'Wrong item' });
    expect(mergeRow(sale(null, null, 9), sale(5, 'Wrong item', 5))).toEqual(merged);
    expect(mergeRow(sale(5, 'A', 5), sale(8, 'B', 8))).toMatchObject({ voidReason: 'A' });
    expect(mergeRow(sale(5, 'Juan paid', 5), sale(5, ERASED, 7))).toMatchObject({ voidReason: ERASED });
  });

  test('an erased customer stays erased', () => {
    const suki = (name: string, note: string | null, updatedAt: number): Row => ({ id: 'k', name, note, updatedAt, deletedAt: null });
    const merged = mergeRow(suki(ERASED_NAME, null, 5), suki('Juan', 'owes a lot', 50));
    expect(merged).toMatchObject({ name: ERASED_NAME, note: null });
    expect(mergeRow(suki('Juan', 'x', 50), suki(ERASED_NAME, null, 5))).toEqual(merged);
  });
});

describe('two undos of one entry', () => {
  test('the earlier undo stays, ties by id', () => {
    expect(earlierUndo({ at: 1, id: 'b' }, { at: 2, id: 'a' })).toBe(true);
    expect(earlierUndo({ at: 2, id: 'a' }, { at: 1, id: 'b' })).toBe(false);
    expect(earlierUndo({ at: 1, id: 'a' }, { at: 1, id: 'b' })).toBe(true);
  });
});
