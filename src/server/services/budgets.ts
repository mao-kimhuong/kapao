import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { isValidPeriod } from "@/lib/dates";
import { CURRENCIES, parseAmount, type Currency } from "@/lib/money";
import { db, rows, schema } from "../db";
import { assertUsableCategory } from "./categories";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";

const { budgets } = schema;

export type BudgetStatus = "ok" | "near" | "over";

export type Budget = {
  id: string;
  categoryId: string;
  nameEn: string;
  nameKm: string;
  icon: string;
  month: string;
  amount: string;
  currency: Currency;
  /** Spent in the budget's currency, unrounded, from SQL with each record's rate */
  spent: string;
  status: BudgetStatus;
};

const monthSchema = z.string().refine((m) => isValidPeriod("month", m), "month");

/**
 * Budgets of a month with what was spent, all in SQL. "near" is 80% or
 * more, "over" is 100% or more.
 */
export async function listBudgets(userId: string, month: string, categoryId?: string): Promise<Budget[]> {
  checkUserId(userId);
  parse(monthSchema, month);
  const first = `${month}-01`;
  return rows<Budget>(sql`
    select b.id, b.category_id as "categoryId", c.name_en as "nameEn", c.name_km as "nameKm", c.icon,
      ${month} as month, b.amount, b.currency, s.spent::text as spent,
      case when s.spent >= b.amount then 'over' when s.spent >= b.amount * 0.8 then 'near' else 'ok' end as status
    from budgets b
    join categories c on c.id = b.category_id
    cross join lateral (
      select coalesce(sum(case
          when t.currency = b.currency then t.amount
          when b.currency = 'USD' then t.amount / t.khr_per_usd
          else t.amount * t.khr_per_usd end), 0) as spent
      from transactions t
      where t.user_id = b.user_id and t.category_id = b.category_id and t.type = 'expense'
        and t.deleted_at is null
        and t.date >= ${first}::date and t.date < (${first}::date + interval '1 month')
    ) s
    where b.user_id = ${userId}::uuid and b.month = ${first}::date
      ${categoryId ? sql`and b.category_id = ${categoryId}::uuid` : sql``}
    order by s.spent / b.amount desc, c.sort_order, c.name_en`);
}

const budgetSchema = z
  .object({
    categoryId: idSchema,
    month: monthSchema,
    amount: z.string().max(32),
    currency: z.enum(CURRENCIES),
  })
  .transform((v, ctx) => {
    const amount = parseAmount(v.amount, v.currency);
    if (!amount) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "amount" });
      return z.NEVER;
    }
    return { ...v, amount };
  });

/** Creates or changes the budget of a category for a month. */
export async function setBudget(userId: string, input: unknown): Promise<void> {
  checkUserId(userId);
  const v = parse(budgetSchema, input);
  await assertUsableCategory(userId, v.categoryId, "expense", true);
  await db()
    .insert(budgets)
    .values({ userId, categoryId: v.categoryId, month: `${v.month}-01`, amount: v.amount, currency: v.currency })
    .onConflictDoUpdate({
      target: [budgets.userId, budgets.categoryId, budgets.month],
      set: { amount: v.amount, currency: v.currency, updatedAt: new Date() },
    });
}

export async function removeBudget(userId: string, budgetId: string): Promise<void> {
  checkUserId(userId);
  if (!idSchema.safeParse(budgetId).success) throw new ServiceError("not_found");
  const deleted = await db()
    .delete(budgets)
    .where(and(eq(budgets.userId, userId), eq(budgets.id, budgetId)))
    .returning({ id: budgets.id });
  if (deleted.length === 0) throw new ServiceError("not_found");
}

/** Copies budgets from one month to another, keeping any already set there. */
export async function copyBudgets(userId: string, fromMonth: string, toMonth: string): Promise<number> {
  checkUserId(userId);
  parse(monthSchema, fromMonth);
  parse(monthSchema, toMonth);
  const copied = await rows<{ id: string }>(sql`
    insert into budgets (user_id, category_id, month, amount, currency)
    select b.user_id, b.category_id, ${`${toMonth}-01`}::date, b.amount, b.currency
    from budgets b
    join categories c on c.id = b.category_id and c.archived_at is null
    where b.user_id = ${userId}::uuid and b.month = ${`${fromMonth}-01`}::date
    on conflict (user_id, category_id, month) do nothing
    returning id`);
  return copied.length;
}

/** The budget of a record's category in its month, if it is at 80% or more. */
export async function budgetAlertFor(userId: string, categoryId: string, date: string): Promise<Budget | null> {
  const [budget] = await listBudgets(userId, date.slice(0, 7), categoryId);
  return budget && budget.status !== "ok" ? budget : null;
}
