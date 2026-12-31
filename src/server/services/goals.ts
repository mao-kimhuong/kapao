import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { isValidDate } from "@/lib/dates";
import { CURRENCIES, parseAmount, toScaled, type Currency } from "@/lib/money";
import { db, rows, schema } from "../db";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";

const { goals, goalDeposits } = schema;

export type Goal = {
  id: string;
  name: string;
  target: string;
  currency: Currency;
  deadline: string | null;
  /** Deposits minus withdrawals, from SQL */
  saved: string;
};

export type GoalDeposit = { id: string; kind: "deposit" | "withdraw"; amount: string; date: string; note: string | null };

const goalSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    target: z.string().max(32),
    currency: z.enum(CURRENCIES),
    deadline: z
      .string()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || isValidDate(v)),
  })
  .transform((v, ctx) => {
    const target = parseAmount(v.target, v.currency);
    if (!target) {
      ctx.addIssue({ code: "custom", path: ["target"], message: "amount" });
      return z.NEVER;
    }
    return { ...v, target };
  });

const savedSql = sql<string>`coalesce((select sum(case when d.kind = 'deposit' then d.amount else -d.amount end)
  from goal_deposits d where d.user_id = g.user_id and d.goal_id = g.id), 0)::text`;

export async function listGoals(userId: string): Promise<Goal[]> {
  checkUserId(userId);
  return rows<Goal>(sql`
    select g.id, g.name, g.target, g.currency, to_char(g.deadline, 'YYYY-MM-DD') as deadline, ${savedSql} as saved
    from goals g where g.user_id = ${userId}::uuid
    order by g.deadline nulls last, g.created_at`);
}

export async function getGoal(userId: string, goalId: string): Promise<Goal> {
  checkUserId(userId);
  if (!idSchema.safeParse(goalId).success) throw new ServiceError("not_found");
  const [goal] = await rows<Goal>(sql`
    select g.id, g.name, g.target, g.currency, to_char(g.deadline, 'YYYY-MM-DD') as deadline, ${savedSql} as saved
    from goals g where g.user_id = ${userId}::uuid and g.id = ${goalId}::uuid`);
  if (!goal) throw new ServiceError("not_found");
  return goal;
}

export async function createGoal(userId: string, input: unknown): Promise<Goal> {
  checkUserId(userId);
  const v = parse(goalSchema, input);
  const [row] = await db().insert(goals).values({ ...v, userId }).returning({ id: goals.id });
  return getGoal(userId, row.id);
}

/** The currency stays fixed once there are deposits, so their amounts keep meaning. */
export async function updateGoal(userId: string, goalId: string, input: unknown): Promise<Goal> {
  checkUserId(userId);
  const v = parse(goalSchema, input);
  const current = await getGoal(userId, goalId);
  if (v.currency !== current.currency && toScaled(current.saved, 2) !== 0n) throw new ServiceError("invalid", "currency");
  await db()
    .update(goals)
    .set({ ...v, updatedAt: new Date() })
    .where(and(eq(goals.userId, userId), eq(goals.id, goalId)));
  return getGoal(userId, goalId);
}

/** Deletes the goal and its deposits. Wallet money is not touched: deposits are notes. */
export async function deleteGoal(userId: string, goalId: string): Promise<void> {
  checkUserId(userId);
  await getGoal(userId, goalId);
  await db().delete(goals).where(and(eq(goals.userId, userId), eq(goals.id, goalId)));
}

const depositSchema = z.object({
  kind: z.enum(["deposit", "withdraw"]),
  amount: z.string().max(32),
  date: z.string().refine(isValidDate),
  note: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v : null)),
});

/** Adds money to a goal or takes some out. You cannot take out more than was saved. */
export async function addGoalDeposit(userId: string, goalId: string, input: unknown): Promise<Goal> {
  checkUserId(userId);
  const v = parse(depositSchema, input);
  const goal = await getGoal(userId, goalId);
  const amount = parseAmount(v.amount, goal.currency);
  if (!amount) throw new ServiceError("invalid", "amount");
  if (v.kind === "withdraw" && toScaled(amount, 2) > toScaled(goal.saved, 2)) {
    throw new ServiceError("invalid", "amount");
  }
  await db().insert(goalDeposits).values({ ...v, amount, userId, goalId });
  return getGoal(userId, goalId);
}

export async function listGoalDeposits(userId: string, goalId: string): Promise<GoalDeposit[]> {
  checkUserId(userId);
  await getGoal(userId, goalId);
  const found = await db()
    .select({
      id: goalDeposits.id,
      kind: goalDeposits.kind,
      amount: goalDeposits.amount,
      date: goalDeposits.date,
      note: goalDeposits.note,
    })
    .from(goalDeposits)
    .where(and(eq(goalDeposits.userId, userId), eq(goalDeposits.goalId, goalId)))
    .orderBy(desc(goalDeposits.date), desc(goalDeposits.createdAt));
  return found as GoalDeposit[];
}

export async function deleteGoalDeposit(userId: string, depositId: string): Promise<void> {
  checkUserId(userId);
  if (!idSchema.safeParse(depositId).success) throw new ServiceError("not_found");
  const deleted = await db()
    .delete(goalDeposits)
    .where(and(eq(goalDeposits.userId, userId), eq(goalDeposits.id, depositId)))
    .returning({ id: goalDeposits.id });
  if (deleted.length === 0) throw new ServiceError("not_found");
}
