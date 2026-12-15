/** How fast a product sells, in a short sentence. */
import { formatStock } from '../logic/quantity';

type Selling = { baseUnit: 'piece' | 'gram'; enoughData: boolean; avgPerDay: number | null; daysLeft: number | null };

export function daysText(days: number): string {
  if (days < 1) return 'less than 1 day';
  const whole = Math.floor(days);
  return `${whole} ${whole === 1 ? 'day' : 'days'}`;
}

export function sellingText({ baseUnit, enoughData, avgPerDay, daysLeft }: Selling): string {
  if (!enoughData || avgPerDay === null) return 'Not enough sales yet to guess days left';
  if (avgPerDay === 0) return 'No sales in the last 14 days';
  const perDay = baseUnit === 'gram' ? `${Math.round(avgPerDay / 100) / 10} kilo` : `${Math.round(avgPerDay * 10) / 10}`;
  const left = daysLeft === null ? '' : daysLeft === 0 ? ' · Out of stock' : ` · about ${daysText(daysLeft)} left`;
  return `Sells about ${perDay} a day${left}`;
}

/** What to say about an item that is only checked. */
export const markText = (mark: string | null | undefined) => (mark === 'out' ? 'Out' : mark === 'low' ? 'Running low' : 'Enough');

export const stockText = (stock: number, baseUnit: 'piece' | 'gram') =>
  stock <= 0 ? 'Out of stock' : `${formatStock(stock, baseUnit)} in stock`;
