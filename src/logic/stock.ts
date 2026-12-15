import { assertWhole, divideRounded } from './money';
import { activeEntries, type Undoable } from './undo';

export type MovementType = 'sale' | 'restock' | 'count' | 'household' | 'spoilage' | 'return';

/** One change in stock. qty is positive for stock in, negative for stock out. */
export type Movement = Undoable & {
  type: MovementType;
  qty: number;
  /** What this stock cost in total: restocks, and opening stock counted in. */
  paidCentavos?: number;
  /** What was counted. On a cost-only entry (qty 0): how much paidCentavos bought. */
  countedQty?: number;
  /** 'harvest', 'made', 'used' for making something else, or 'latest' for a cost that replaces the old one. */
  why?: string | null;
  /** Order of saving, used when two changes have the same time. */
  seq?: number;
};

/** Stock is always added up from the entries, never stored as one number. */
export function stockOnHand(movements: Movement[]): number {
  return activeEntries(movements).reduce((sum, movement) => sum + movement.qty, 0);
}

/** A stock count saves the difference from what was expected. */
export function countDifference(movements: Movement[], countedQty: number): number {
  assertWhole(countedQty, 'countedQty');
  return countedQty - stockOnHand(movements);
}

export type Inventory = {
  qty: number;
  /** What the stock on hand cost altogether. */
  valueCentavos: number;
  /** The latest known cost: unitCentavos paid for unitQty. */
  unitCentavos: number;
  unitQty: number;
  /** False until something with a price has come in. */
  costKnown: boolean;
};

export const EMPTY_INVENTORY: Inventory = { qty: 0, valueCentavos: 0, unitCentavos: 0, unitQty: 1, costKnown: false };

/** The cost of taking qty out of this inventory. */
export function costOf(inventory: Inventory, qty: number): number {
  const { qty: onHand, valueCentavos, unitCentavos, unitQty } = inventory;
  if (onHand <= 0) return divideRounded(qty * unitCentavos, unitQty);
  if (qty <= onHand) return divideRounded(valueCentavos * qty, onHand);
  return valueCentavos + divideRounded((qty - onHand) * unitCentavos, unitQty);
}

/** The inventory after one more change, newer than everything before it. */
export function applyMovement(before: Inventory, movement: Movement): Inventory {
  const qty = before.qty + movement.qty;
  let { valueCentavos, unitCentavos, unitQty, costKnown } = before;

  // A cost typed in for a product that had none: no stock moves. It never
  // replaces a cost that is already known.
  if (movement.qty === 0 && movement.paidCentavos != null && movement.countedQty) {
    if (costKnown) return before;
    return {
      qty,
      valueCentavos: qty > 0 ? divideRounded(movement.paidCentavos * qty, movement.countedQty) : 0,
      unitCentavos: movement.paidCentavos,
      unitQty: movement.countedQty,
      costKnown: true,
    };
  }

  // Opening stock is a count that carries its cost, so it is treated like a restock.
  if (movement.type === 'restock' || (movement.qty > 0 && movement.paidCentavos != null)) {
    const paid = movement.paidCentavos ?? 0;
    assertWhole(paid, 'paidCentavos');
    if (movement.qty <= 0) throw new Error('A restock must add stock');
    // With nothing (or less) on hand, or stock of unknown cost, there is no old
    // cost to blend with: everything on hand takes the new cost.
    // For an item that is only checked the stock number means little, so the
    // newest price paid is its cost.
    if (before.qty <= 0 || !before.costKnown || movement.why === 'latest') {
      unitCentavos = paid;
      unitQty = movement.qty;
      valueCentavos = qty > 0 ? divideRounded(paid * qty, movement.qty) : 0;
    } else {
      valueCentavos += paid;
      unitCentavos = valueCentavos;
      unitQty = qty;
    }
    costKnown = true;
  } else if (movement.qty < 0) {
    if (before.qty > 0) {
      unitCentavos = valueCentavos;
      unitQty = before.qty;
    }
    valueCentavos = qty > 0 ? valueCentavos - costOf(before, -movement.qty) : 0;
  } else {
    valueCentavos = qty > 0 ? valueCentavos + divideRounded(Math.min(movement.qty, qty) * unitCentavos, unitQty) : 0;
  }
  return { qty, valueCentavos, unitCentavos, unitQty, costKnown };
}

/**
 * Replays the history in order, so undoing an old restock gives the right
 * cost today. Costs already saved on past sales are not changed.
 */
export function inventoryOf(movements: Movement[]): Inventory {
  return activeEntries(movements)
    .slice()
    .sort((a, b) => a.at - b.at || (a.seq ?? 0) - (b.seq ?? 0))
    .reduce(applyMovement, EMPTY_INVENTORY);
}
