/** Groups sales into the points of the report graph. */
import { addDays, manilaDay, manilaHour } from './time';

export type Amount = { at: number; centavos: number };
export type Point = { key: string; label: string; sales: number; profit: number };

/** What a report covers: the last few days, one day, a month or a whole year. */
export type Period =
  | { kind: 'last'; days: number }
  | { kind: 'day'; day: string }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'year'; year: number };

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Two-hour steps through a store day. Earlier and later sales join the ends. */
const HOURS = ['6am', '8am', '10am', '12nn', '2pm', '4pm', '6pm', '8pm'];

function dayLabel(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (days <= 7) return WEEKDAYS[date.getUTCDay()];
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

/** The first and last day a period covers. A month or year that is not over stops today. */
export function periodDays(period: Period, today: string): { first: string; last: string } {
  const two = (n: number) => String(n).padStart(2, '0');
  if (period.kind === 'last') return { first: addDays(today, 1 - period.days), last: today };
  if (period.kind === 'day') return { first: period.day, last: period.day };
  if (period.kind === 'year') {
    return { first: `${period.year}-01-01`, last: [`${period.year}-12-31`, today].sort()[0] };
  }
  const end = new Date(Date.UTC(period.year, period.month, 0)).getUTCDate();
  return { first: `${period.year}-${two(period.month)}-01`, last: [`${period.year}-${two(period.month)}-${two(end)}`, today].sort()[0] };
}

/** True when the graph is drawn by the hour. */
export function byHour(period: Period): boolean {
  return (period.kind === 'last' && period.days === 1) || period.kind === 'day';
}

/** A short name for what is shown, such as "Last 7 days" or "Dec 2026". */
export function periodTitle(period: Period): string {
  if (period.kind === 'last') return period.days === 1 ? 'Through the day' : `Last ${period.days} days`;
  if (period.kind === 'day') {
    const [year, month, day] = period.day.split('-').map(Number);
    return `${MONTHS[month - 1]} ${day}, ${year}`;
  }
  if (period.kind === 'year') return `Year ${period.year}`;
  return `${MONTH_NAMES[period.month - 1]} ${period.year}`;
}

/** One point per hour block, day, or month, in order. */
export function periodSeries(sales: Amount[], profits: Amount[], period: Period, today: string): Point[] {
  const { first, last } = periodDays(period, today);
  const hours = byHour(period);
  let points: Point[];
  if (hours) points = HOURS.map((key) => ({ key, label: key, sales: 0, profit: 0 }));
  else if (period.kind === 'year') {
    const through = Number(last.slice(5, 7));
    points = Array.from({ length: through }, (_, i) => ({
      key: `${period.year}-${String(i + 1).padStart(2, '0')}`,
      label: MONTHS[i],
      sales: 0,
      profit: 0,
    }));
  } else {
    const count = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86400000) + 1;
    const spread = period.kind === 'last' ? period.days : 30;
    points = Array.from({ length: count }, (_, i) => {
      const key = addDays(first, i);
      return { key, label: dayLabel(key, spread), sales: 0, profit: 0 };
    });
  }
  const place = (at: number) => {
    if (hours) {
      if (manilaDay(at) !== first) return undefined;
      return points[Math.min(HOURS.length - 1, Math.max(0, Math.floor((manilaHour(at) - 6) / 2)))];
    }
    const day = manilaDay(at);
    return points.find((p) => (period.kind === 'year' ? p.key === day.slice(0, 7) : p.key === day));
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

/** One point per day ending today, or per two hours when days is 1. */
export function series(sales: Amount[], profits: Amount[], today: string, days: number): Point[] {
  return periodSeries(sales, profits, { kind: 'last', days }, today);
}

/** The full name of a point, such as "Mon, Dec 7", "March 2026" or "10am". */
export function pointName(point: Point): string {
  if (point.key.length === 10) {
    const date = new Date(`${point.key}T00:00:00Z`);
    return `${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  }
  if (point.key.length === 7) return `${MONTH_NAMES[Number(point.key.slice(5)) - 1]} ${point.key.slice(0, 4)}`;
  return point.label;
}
