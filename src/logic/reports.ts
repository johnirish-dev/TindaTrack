/** Groups sales into the points of the report graph. */
import { addDays, manilaDay, manilaHour } from './time';

export type Amount = { at: number; centavos: number };
export type Point = { key: string; label: string; sales: number; profit: number };

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Two-hour steps through a store day. Earlier and later sales join the ends. */
const HOURS = ['6am', '8am', '10am', '12nn', '2pm', '4pm', '6pm', '8pm'];

function dayLabel(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (days <= 7) return WEEKDAYS[date.getUTCDay()];
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

/** One point per day ending today, or per two hours when days is 1. */
export function series(sales: Amount[], profits: Amount[], today: string, days: number): Point[] {
  const keys =
    days === 1 ? HOURS : Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
  const points = keys.map((key) => ({ key, label: days === 1 ? key : dayLabel(key, days), sales: 0, profit: 0 }));
  const place = (at: number) => {
    if (days > 1) return points.find((p) => p.key === manilaDay(at));
    if (manilaDay(at) !== today) return undefined;
    return points[Math.min(HOURS.length - 1, Math.max(0, Math.floor((manilaHour(at) - 6) / 2)))];
  };
  for (const { at, centavos } of sales) {
    const point = place(at);
    if (point) point.sales += centavos;
  }
  for (const { at, centavos } of profits) {
    const point = place(at);
    if (point) point.profit += centavos;
  }
  return points;
}
