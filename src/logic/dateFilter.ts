/** Date choices for a history list. Days are Manila days written "2026-12-07". */
import { addDays } from './time';

export type DateFilter = 'all' | 'week' | 'lastWeek' | 'month' | 'lastMonth' | 'day';

export const DATE_FILTERS: { value: DateFilter; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'week', label: 'This week' },
  { value: 'lastWeek', label: 'Last week' },
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'day', label: 'Pick a date' },
];

/** The Monday of the week that holds this day. */
export function weekStart(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

function monthBefore(day: string): string {
  const [year, month] = day.split('-').map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}

/** True for the days a filter keeps. `picked` is used by 'day'. */
export function inDateFilter(filter: DateFilter, today: string, picked: string | null): (day: string) => boolean {
  const monday = weekStart(today);
  const before = addDays(monday, -7);
  switch (filter) {
    case 'week':
      return (day) => day >= monday && day <= today;
    case 'lastWeek':
      return (day) => day >= before && day < monday;
    case 'month':
      return (day) => day.slice(0, 7) === today.slice(0, 7);
    case 'lastMonth':
      return (day) => day.slice(0, 7) === monthBefore(today);
    case 'day':
      return (day) => day === picked;
    default:
      return () => true;
  }
}

/** The days to show in a month grid: blanks first so day 1 sits under its weekday (Monday first). */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const blanks = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length: count }, (_, i) => `${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`),
  ];
}
