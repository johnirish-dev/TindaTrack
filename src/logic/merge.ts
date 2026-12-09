/**
 * Rules for joining the records of two phones. Pure: the database code in
 * `src/db/sync.ts` asks these questions. Every rule gives the same answer on
 * every phone, whatever order the records arrive in, so all phones end up with
 * the same data.
 */
export type Row = Record<string, string | number | null>;

/** The text that replaces what was typed about an erased customer. */
export const ERASED = 'Erased';
export const ERASED_NAME = 'Erased customer';

/** Stable text of a row, to break a tie between two edits made at the same moment. */
function fingerprint(row: Row): string {
  return JSON.stringify(Object.keys(row).sort().map((key) => [key, row[key]]));
}

/** Positive when `a` is the newer edit. The same moment is settled by the content. */
function newer(a: Row, b: Row): number {
  const by = Number(a.updatedAt) - Number(b.updatedAt);
  if (by) return by;
  const [x, y] = [fingerprint(a), fingerprint(b)];
  return x === y ? 0 : x > y ? 1 : -1;
}

/**
 * The row to keep when both phones have the record. The newer edit wins, except
 * what must never come back: a deleted or undone record stays that way, and an
 * erased customer stays erased, even if someone edited it offline later.
 */
export function mergeRow(local: Row, incoming: Row): Row {
  const merged: Row = { ...(newer(local, incoming) >= 0 ? local : incoming) };
  merged.updatedAt = Math.max(Number(local.updatedAt), Number(incoming.updatedAt));

  if ('deletedAt' in merged) {
    const [a, b] = [local.deletedAt, incoming.deletedAt];
    merged.deletedAt = a === null ? b : b === null ? a : Math.min(Number(a), Number(b));
  }
  if ('voidedAt' in merged) {
    const [a, b] = [local.voidedAt, incoming.voidedAt];
    if (a !== null || b !== null) {
      // Take the undo, and its reason, from the side that did it first.
      const from = b === null || (a !== null && Number(a) <= Number(b)) ? local : incoming;
      merged.voidedAt = from.voidedAt;
      merged.voidReason = from.voidReason;
    }
    if (local.voidReason === ERASED || incoming.voidReason === ERASED) merged.voidReason = ERASED;
  }
  if ('name' in merged && 'note' in merged && (local.name === ERASED_NAME || incoming.name === ERASED_NAME)) {
    merged.name = ERASED_NAME;
    merged.note = null;
  }
  return merged;
}

/** True when `a` goes before `b`: earlier time first, ties by id. */
function firstOf(a: { at: number; id: string }, b: typeof a): boolean {
  return a.at !== b.at ? a.at < b.at : a.id < b.id;
}

/**
 * Two phones undid the same entry. Only one undo may stay, or the stock or
 * money would be put back twice: the earlier one stays, ties go by id.
 */
export function earlierUndo(a: { at: number; id: string }, b: { at: number; id: string }): boolean {
  return firstOf(a, b);
}
