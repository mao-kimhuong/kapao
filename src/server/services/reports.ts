import { sql } from "drizzle-orm";
import { isValidPeriod, periodRange, shiftPeriod, type PeriodKind } from "@/lib/dates";
import { rows } from "../db";
import { checkUserId, ServiceError } from "./errors";

// Every total here is calculated in SQL from records, never stored.
// Conversion uses each record's own rate: KHR to USD = amount / rate,
// USD to KHR = amount x rate. Sums stay unrounded; the UI rounds for display.

const USD = sql.raw(`case when t.currency = 'USD' then t.amount else t.amount / t.khr_per_usd end`);
const KHR = sql.raw(`case when t.currency = 'KHR' then t.amount else t.amount * t.khr_per_usd end`);

export type Totals = {
  incomeUsd: string;
  expenseUsd: string;
  netUsd: string;
  incomeKhr: string;
  expenseKhr: string;
  netKhr: string;
  count: number;
};

export type CategoryTotal = {
  categoryId: string;
  nameEn: string;
  nameKm: string;
  icon: string;
  usd: string;
  khr: string;
};

export type SeriesPoint = { key: string; expenseUsd: string; expenseKhr: string; incomeUsd: string; incomeKhr: string };

function range(userId: string, from: string, to: string) {
  return sql`t.user_id = ${userId}::uuid and t.deleted_at is null and t.date between ${from}::date and ${to}::date`;
}

export async function totals(userId: string, from: string, to: string): Promise<Totals> {
  checkUserId(userId);
  const [row] = await rows<Record<string, string | number>>(sql`
    select
      coalesce(sum(${USD}) filter (where t.type = 'income'), 0)::text as "incomeUsd",
      coalesce(sum(${USD}) filter (where t.type = 'expense'), 0)::text as "expenseUsd",
      coalesce(sum(case when t.type = 'income' then ${USD} else -(${USD}) end), 0)::text as "netUsd",
      coalesce(sum(${KHR}) filter (where t.type = 'income'), 0)::text as "incomeKhr",
      coalesce(sum(${KHR}) filter (where t.type = 'expense'), 0)::text as "expenseKhr",
      coalesce(sum(case when t.type = 'income' then ${KHR} else -(${KHR}) end), 0)::text as "netKhr",
      count(*)::int as "count"
    from transactions t
    where ${range(userId, from, to)}`);
  return { ...(row as Omit<Totals, "count">), count: Number(row.count) };
}

export async function byCategory(
  userId: string,
  from: string,
  to: string,
  type: "expense" | "income" = "expense",
): Promise<CategoryTotal[]> {
  checkUserId(userId);
  return rows<CategoryTotal>(sql`
    select c.id as "categoryId", c.name_en as "nameEn", c.name_km as "nameKm", c.icon,
      sum(${USD})::text as usd, sum(${KHR})::text as khr
    from transactions t
    join categories c on c.id = t.category_id
    where ${range(userId, from, to)} and t.type = ${type}
    group by c.id, c.name_en, c.name_km, c.icon
    order by sum(${USD}) desc, c.name_en`);
}

/** Totals per day ("YYYY-MM-DD") or per month ("YYYY-MM"). Only days with records. */
export async function series(userId: string, from: string, to: string, unit: "day" | "month"): Promise<SeriesPoint[]> {
  checkUserId(userId);
  const key = unit === "day" ? sql.raw(`to_char(t.date, 'YYYY-MM-DD')`) : sql.raw(`to_char(t.date, 'YYYY-MM')`);
  return rows<SeriesPoint>(sql`
    select ${key} as key,
      coalesce(sum(${USD}) filter (where t.type = 'expense'), 0)::text as "expenseUsd",
      coalesce(sum(${KHR}) filter (where t.type = 'expense'), 0)::text as "expenseKhr",
      coalesce(sum(${USD}) filter (where t.type = 'income'), 0)::text as "incomeUsd",
      coalesce(sum(${KHR}) filter (where t.type = 'income'), 0)::text as "incomeKhr"
    from transactions t
    where ${range(userId, from, to)}
    group by 1
    order by 1`);
}

export type Report = {
  kind: PeriodKind;
  period: string;
  from: string;
  to: string;
  totals: Totals;
  previous: Totals;
  byCategory: CategoryTotal[];
  series: SeriesPoint[];
};

/** A Day, Month or Year report, with the previous period for comparison. */
export async function getReport(userId: string, kind: PeriodKind, period: string): Promise<Report> {
  checkUserId(userId);
  if (!isValidPeriod(kind, period)) throw new ServiceError("invalid", "period");
  const { from, to } = periodRange(kind, period);
  const prev = periodRange(kind, shiftPeriod(kind, period, -1));
  const [current, previous, categories, points] = await Promise.all([
    totals(userId, from, to),
    totals(userId, prev.from, prev.to),
    byCategory(userId, from, to),
    kind === "day" ? Promise.resolve([]) : series(userId, from, to, kind === "month" ? "day" : "month"),
  ]);
  return { kind, period, from, to, totals: current, previous, byCategory: categories, series: points };
}

/** Income and spending per month for all time, newest first (for exports). */
export async function monthlyTotals(userId: string): Promise<(SeriesPoint & { netUsd: string; netKhr: string })[]> {
  checkUserId(userId);
  return rows(sql`
    select to_char(t.date, 'YYYY-MM') as key,
      coalesce(sum(${USD}) filter (where t.type = 'expense'), 0)::text as "expenseUsd",
      coalesce(sum(${KHR}) filter (where t.type = 'expense'), 0)::text as "expenseKhr",
      coalesce(sum(${USD}) filter (where t.type = 'income'), 0)::text as "incomeUsd",
      coalesce(sum(${KHR}) filter (where t.type = 'income'), 0)::text as "incomeKhr",
      coalesce(sum(case when t.type = 'income' then ${USD} else -(${USD}) end), 0)::text as "netUsd",
      coalesce(sum(case when t.type = 'income' then ${KHR} else -(${KHR}) end), 0)::text as "netKhr"
    from transactions t
    where t.user_id = ${userId}::uuid and t.deleted_at is null
    group by 1
    order by 1 desc`);
}
