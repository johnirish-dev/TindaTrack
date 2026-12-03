import { assertWhole } from './money';
import { activeEntries, type Undoable } from './undo';

/**
 * charge: took goods on utang (also used when claiming left money as goods)
 * payment: paid utang; any extra stays as credit
 * deposit: left money with the store
 * withdrawal: took left money back as cash
 * None of these is sales or profit by itself.
 */
export type UtangType = 'charge' | 'payment' | 'deposit' | 'withdrawal';

export type UtangEntry = Undoable & { type: UtangType; amountCentavos: number; note?: string };

const isDebit = (entry: UtangEntry) => entry.type === 'charge' || entry.type === 'withdrawal';

/** Positive: they owe the store. Negative: the store is holding their money. */
export function balanceOf(entries: UtangEntry[]): number {
  return activeEntries(entries).reduce((sum, entry) => {
    assertWhole(entry.amountCentavos, 'amountCentavos');
    if (entry.amountCentavos <= 0) throw new Error('Amount must be more than zero');
    return sum + (isDebit(entry) ? entry.amountCentavos : -entry.amountCentavos);
  }, 0);
}

export const owedBy = (entries: UtangEntry[]) => Math.max(0, balanceOf(entries));
export const heldFor = (entries: UtangEntry[]) => Math.max(0, -balanceOf(entries));

/** Only money actually being held can be taken back as cash. */
export function assertCanWithdraw(entries: UtangEntry[], amountCentavos: number): void {
  if (amountCentavos > heldFor(entries)) throw new Error('Mas malaki sa iniwan na pera');
}

/** When the oldest still-unpaid utang was made. Payments cover oldest first. */
export function oldestUnpaidAt(entries: UtangEntry[]): number | null {
  const active = activeEntries(entries);
  let paid = active.filter((e) => !isDebit(e)).reduce((sum, e) => sum + e.amountCentavos, 0);
  for (const debit of active.filter(isDebit).sort((a, b) => a.at - b.at)) {
    if (paid < debit.amountCentavos) return debit.at;
    paid -= debit.amountCentavos;
  }
  return null;
}
