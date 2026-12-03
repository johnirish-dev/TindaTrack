/**
 * Nothing is erased. Undoing adds a second entry that points at the first and
 * says why. It carries the opposite amounts, so adding up every row cancels
 * out; calculations that care about history skip both.
 */
export type Undoable = { id: string; at: number; reversesId?: string; reason?: string };

export function activeEntries<T extends Undoable>(entries: T[]): T[] {
  const reversed = new Set(entries.map((entry) => entry.reversesId).filter(Boolean));
  return entries.filter((entry) => !entry.reversesId && !reversed.has(entry.id));
}

export function reversalOf<T extends Undoable>(
  entries: T[],
  targetId: string,
  newId: string,
  at: number,
  reason: string,
): T {
  const target = activeEntries(entries).find((entry) => entry.id === targetId);
  if (!target) throw new Error('That entry does not exist or was already undone');
  if (!reason.trim()) throw new Error('A reason is needed');
  const reversal: Record<string, unknown> = { ...target, id: newId, at, reversesId: targetId, reason: reason.trim() };
  // The data layer gives the new row its own sync times; notes and what was
  // counted are not copied.
  for (const field of ['note', 'countedQty', 'createdAt', 'updatedAt', 'deletedAt']) delete reversal[field];
  for (const field of ['qty', 'baseQty', 'count', 'amountCentavos', 'paidCentavos', 'totalCentavos', 'costCentavos']) {
    const value = reversal[field];
    if (typeof value === 'number') reversal[field] = -value;
  }
  return reversal as T;
}
