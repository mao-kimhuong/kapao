import en from "@/messages/en.json";
import km from "@/messages/km.json";

// Calendar days as "YYYY-MM-DD" strings in the user's time zone.
// A record's date is the user's local day, never the UTC day.

export const DEFAULT_TIME_ZONE = "Asia/Phnom_Penh";

export type PeriodKind = "day" | "month" | "year";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The calendar day it is now in a time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export function isValidDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return y >= 1900 && y <= 9999 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

export function makeDate(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function splitDate(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

export function addDays(date: string, days: number): string {
  const { year, month, day } = splitDate(date);
  const t = new Date(Date.UTC(year, month - 1, day + days));
  return makeDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Weekday 0 (Sunday) to 6 for a calendar day. */
export function weekday(date: string): number {
  const { year, month, day } = splitDate(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** A period is "YYYY-MM-DD", "YYYY-MM" or "YYYY". */
export function isValidPeriod(kind: PeriodKind, value: string): boolean {
  if (kind === "day") return isValidDate(value);
  if (kind === "month") return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0, 4)) >= 1900;
  return /^\d{4}$/.test(value) && Number(value) >= 1900;
}

export function periodOf(kind: PeriodKind, date: string): string {
  if (kind === "day") return date;
  if (kind === "month") return date.slice(0, 7);
  return date.slice(0, 4);
}

/** First and last day (both inclusive) of a period. */
export function periodRange(kind: PeriodKind, value: string): { from: string; to: string } {
  if (kind === "day") return { from: value, to: value };
  if (kind === "month") {
    const [y, m] = value.split("-").map(Number);
    return { from: makeDate(y, m, 1), to: makeDate(y, m, daysInMonth(y, m)) };
  }
  const y = Number(value);
  return { from: makeDate(y, 1, 1), to: makeDate(y, 12, 31) };
}

export function shiftPeriod(kind: PeriodKind, value: string, step: number): string {
  if (kind === "day") return addDays(value, step);
  if (kind === "month") {
    const [y, m] = value.split("-").map(Number);
    const index = y * 12 + (m - 1) + step;
    return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`;
  }
  return pad(Number(value) + step, 4);
}

// Display. Names come from the message files so both languages match the
// approved wording; digits stay Latin.

type CalendarNames = { months: string[]; monthsShort: string[]; weekdays: string[] };

function names(locale: string): CalendarNames {
  return (locale === "km" ? km : en).calendar;
}

export function monthName(locale: string, month: number): string {
  return names(locale).months[month - 1];
}

/** "Thursday, 31 December 2026" / "ថ្ងៃព្រហស្បតិ៍ 31 ធ្នូ 2026" */
export function formatLongDate(locale: string, date: string): string {
  const { year, month, day } = splitDate(date);
  const wd = names(locale).weekdays[weekday(date)];
  return locale === "km"
    ? `${wd} ${day} ${monthName(locale, month)} ${year}`
    : `${wd}, ${day} ${monthName(locale, month)} ${year}`;
}

/** "31 Dec 2026" / "31 ធ្នូ 2026" */
export function formatShortDate(locale: string, date: string): string {
  const { year, month, day } = splitDate(date);
  return `${day} ${names(locale).monthsShort[month - 1]} ${year}`;
}

/** "31 Dec" / "31 ធ្នូ" */
export function formatDayMonth(locale: string, date: string): string {
  const { month, day } = splitDate(date);
  return `${day} ${names(locale).monthsShort[month - 1]}`;
}

/** Label for a period: a date, "December 2026" or "2026". */
export function formatPeriod(locale: string, kind: PeriodKind, value: string): string {
  if (kind === "day") return formatLongDate(locale, value);
  if (kind === "month") {
    const [y, m] = value.split("-").map(Number);
    return `${monthName(locale, m)} ${y}`;
  }
  return value;
}
