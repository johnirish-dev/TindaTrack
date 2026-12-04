/** Stock as people say it: pieces, or kilos for goods counted in grams. */
export function formatStock(qty: number, baseUnit: 'piece' | 'gram'): string {
  if (baseUnit === 'piece') return `${qty} piraso`;
  return `${Math.round(qty / 10) / 100} kilo`;
}
