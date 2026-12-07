/** Pure rules for what happens after new stock comes in. */

/**
 * True when selling at this price leaves less than 10% profit on cost.
 * The cost is what unitCentavos paid for unitQty (the average cost in stock);
 * baseQty is how much of the product this size sells.
 */
export function needsNewPrice(priceCentavos: number, unitCentavos: number, unitQty: number, baseQty: number): boolean {
  return priceCentavos * unitQty * 10 < unitCentavos * baseQty * 11;
}
