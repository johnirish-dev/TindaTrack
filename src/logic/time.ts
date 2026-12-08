/**
 * "Today" follows Philippine time, which is always UTC+8 (no daylight saving).
 * Times are stored as milliseconds; a day is written as "2026-12-03".
 */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function manilaDay(at: number): string {
  return new Date(at + MANILA_OFFSET_MS).toISOString().slice(0, 10);
}

/** 0 to 23, Philippine time. */
export function manilaHour(at: number): number {
  return new Date(at + MANILA_OFFSET_MS).getUTCHours();
}

/** The first moment of a Manila day, and of the next one. */
export function dayBounds(day: string): [number, number] {
  const start = Date.parse(`${day}T00:00:00Z`) - MANILA_OFFSET_MS;
  return [start, start + DAY_MS];
}

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
}
