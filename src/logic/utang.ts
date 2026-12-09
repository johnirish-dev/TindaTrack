import { assertWhole } from './money';
import { manilaDay } from './time';
import { activeEntries, type Undoable } from './undo';

/**
 * Two separate balances per suki. Nothing moves between them by itself.
 *
 * Utang:      charge (took goods on utang), payment (paid utang)
 * Left money: deposit (left money with the store),
 *             withdrawal (took some or all of it, as cash or goods)
 *
 * To use left money for utang, the user chooses to: that is one withdrawal
 * and one payment. None of these is sales or profit by itself.
 */
export type UtangType = 'charge' | 'payment' | 'deposit' | 'withdrawal';

/** `forDay` ("2026-12-07") on a payment means it was made for the utang of that day. */
export type UtangEntry = Undoable & { type: UtangType; amountCentavos: number; note?: string; forDay?: string };

function assertAmount(amountCentavos: number): void {
  assertWhole(amountCentavos, 'amountCentavos');
  if (amountCentavos <= 0) throw new Error('Amount must be more than zero');
}

function total(entries: UtangEntry[], type: UtangType): number {
  return activeEntries(entries)
    .filter((entry) => entry.type === type)
    .reduce((sum, entry) => sum + entry.amountCentavos, 0);
}

/** What they still owe. */
export const owedBy = (entries: UtangEntry[]) => total(entries, 'charge') - total(entries, 'payment');

/** Their money the store is still holding. */
export const heldFor = (entries: UtangEntry[]) => total(entries, 'deposit') - total(entries, 'withdrawal');

/** Money handed over for utang: any extra becomes left money. */
export function splitPayment(entries: UtangEntry[], amountCentavos: number) {
  assertAmount(amountCentavos);
  const paymentCentavos = Math.min(amountCentavos, Math.max(0, owedBy(entries)));
  return { paymentCentavos, depositCentavos: amountCentavos - paymentCentavos };
}

export function assertCanWithdraw(entries: UtangEntry[], amountCentavos: number): void {
  assertAmount(amountCentavos);
  if (amountCentavos > heldFor(entries)) throw new Error('More than the money left');
}

/**
 * Blocks an undo that would leave a balance below zero: for example undoing
 * left money that was already taken. Undo the later entry first.
 */
export function assertCanUndo(entries: UtangEntry[], ...targetIds: string[]): void {
  const rest = activeEntries(entries).filter((entry) => !targetIds.includes(entry.id));
  if (heldFor(rest) < 0) throw new Error('The money was already taken: undo that first');
  if (owedBy(rest) < 0) throw new Error('This is already paid: undo the payment first');
}

export type Balance = { name: string; owedCentavos: number; oldestAt: number | null };

/** Biggest or oldest debt first; those who owe nothing go last, by name. */
export function sortByDebt<T extends Balance>(list: T[], by: 'biggest' | 'oldest'): T[] {
  return [...list].sort((a, b) => {
    const owes = Number(b.owedCentavos > 0) - Number(a.owedCentavos > 0);
    if (owes) return owes;
    const order = by === 'biggest' ? b.owedCentavos - a.owedCentavos : (a.oldestAt ?? 0) - (b.oldestAt ?? 0);
    return order || a.name.localeCompare(b.name);
  });
}

/**
 * How much of each charge is still unpaid. A payment made for one day covers
 * that day's charges first, oldest first. Every other payment, and whatever a
 * day payment cannot use, covers the oldest charges first.
 */
export function unpaidByCharge(entries: UtangEntry[]): Map<string, number> {
  const active = activeEntries(entries);
  // Same moment: by id, so every phone settles the same way.
  const charges = active.filter((entry) => entry.type === 'charge').sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const left = new Map(charges.map((charge) => [charge.id, charge.amountCentavos]));
  const cover = (list: UtangEntry[], amount: number) => {
    for (const charge of list) {
      const open = left.get(charge.id) ?? 0;
      const take = Math.min(open, amount);
      left.set(charge.id, open - take);
      amount -= take;
    }
    return amount;
  };
  let loose = 0;
  for (const payment of active.filter((entry) => entry.type === 'payment')) {
    loose += payment.forDay
      ? cover(charges.filter((charge) => manilaDay(charge.at) === payment.forDay), payment.amountCentavos)
      : payment.amountCentavos;
  }
  cover(charges, loose);
  return left;
}

/** What is still unpaid from one day's utang. */
export function unpaidOnDay(entries: UtangEntry[], day: string): number {
  const left = unpaidByCharge(entries);
  return activeEntries(entries)
    .filter((entry) => entry.type === 'charge' && manilaDay(entry.at) === day)
    .reduce((sum, entry) => sum + (left.get(entry.id) ?? 0), 0);
}

/** When the oldest still-unpaid utang was made. */
export function oldestUnpaidAt(entries: UtangEntry[]): number | null {
  const left = unpaidByCharge(entries);
  const open = activeEntries(entries)
    .filter((entry) => entry.type === 'charge' && (left.get(entry.id) ?? 0) > 0)
    .sort((a, b) => a.at - b.at);
  return open[0]?.at ?? null;
}
