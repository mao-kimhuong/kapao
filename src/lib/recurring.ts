import { addDays, daysInMonth, makeDate, splitDate } from "./dates";

export const FREQUENCIES = ["weekly", "monthly", "yearly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/**
 * The date of occurrence `n` (0 = the start date). Always counted from the
 * start, so the 31st stays the 31st: 31 Jan, 28 Feb, 31 Mar. A month or year
 * without that day uses its last day (29 Feb becomes 28 Feb in other years).
 */
export function occurrence(start: string, frequency: Frequency, n: number): string {
  if (frequency === "weekly") return addDays(start, 7 * n);
  const { year, month, day } = splitDate(start);
  const index = frequency === "monthly" ? year * 12 + (month - 1) + n : (year + n) * 12 + (month - 1);
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return makeDate(y, m, Math.min(day, daysInMonth(y, m)));
}
