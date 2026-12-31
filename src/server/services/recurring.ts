import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { isValidDate, todayIn } from "@/lib/dates";
import { CURRENCIES, parseAmount, type Currency } from "@/lib/money";
import { FREQUENCIES, occurrence, type Frequency } from "@/lib/recurring";
import { db, rows, schema } from "../db";
import { assertUsableCategory, RECORD_TYPES, type RecordType } from "./categories";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";
import { getSettings } from "./settings";
import { createTransaction } from "./transactions";
import { assertOwnWallet } from "./wallets";
import { reportError } from "../report-error";

const { recurringRules, categories, wallets } = schema;

/** At most this many records per rule per run, so a very old start date cannot run away. */
const MAX_PER_RUN = 400;

export type RecurringRule = {
  id: string;
  type: RecordType;
  amount: string;
  currency: Currency;
  walletId: string;
  walletName: string;
  categoryId: string;
  categoryNameEn: string;
  categoryNameKm: string;
  categoryIcon: string;
  note: string | null;
  frequency: Frequency;
  startDate: string;
  endDate: string | null;
  nextDate: string;
  paused: boolean;
  /** Ended: the next date is after the end date */
  ended: boolean;
};

const ruleSchema = z
  .object({
    type: z.enum(RECORD_TYPES),
    amount: z.string().max(32),
    currency: z.enum(CURRENCIES),
    walletId: idSchema,
    categoryId: idSchema,
    note: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((v) => (v ? v : null)),
    frequency: z.enum(FREQUENCIES),
    startDate: z.string().refine(isValidDate),
    endDate: z
      .string()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || isValidDate(v)),
  })
  .transform((v, ctx) => {
    const amount = parseAmount(v.amount, v.currency);
    if (!amount) ctx.addIssue({ code: "custom", path: ["amount"], message: "amount" });
    if (v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "end" });
    if (!amount || (v.endDate && v.endDate < v.startDate)) return z.NEVER;
    return { ...v, amount };
  });

function select() {
  return db()
    .select({
      id: recurringRules.id,
      type: recurringRules.type,
      amount: recurringRules.amount,
      currency: recurringRules.currency,
      walletId: recurringRules.walletId,
      walletName: wallets.name,
      categoryId: recurringRules.categoryId,
      categoryNameEn: categories.nameEn,
      categoryNameKm: categories.nameKm,
      categoryIcon: categories.icon,
      note: recurringRules.note,
      frequency: recurringRules.frequency,
      startDate: recurringRules.startDate,
      endDate: recurringRules.endDate,
      nextDate: recurringRules.nextDate,
      pausedAt: recurringRules.pausedAt,
    })
    .from(recurringRules)
    .innerJoin(wallets, and(eq(wallets.id, recurringRules.walletId), eq(wallets.userId, recurringRules.userId)))
    .innerJoin(categories, eq(categories.id, recurringRules.categoryId))
    .$dynamic();
}

type Row = Awaited<ReturnType<ReturnType<typeof select>["execute"]>>[number];

function toRule(r: Row): RecurringRule {
  const { pausedAt, ...rest } = r;
  return {
    ...(rest as Omit<RecurringRule, "paused" | "ended">),
    paused: pausedAt !== null,
    ended: r.endDate !== null && r.nextDate > r.endDate,
  };
}

export async function listRecurring(userId: string): Promise<RecurringRule[]> {
  checkUserId(userId);
  const found = await select()
    .where(eq(recurringRules.userId, userId))
    .orderBy(asc(recurringRules.nextDate), asc(recurringRules.createdAt));
  return found.map(toRule);
}

export async function getRecurring(userId: string, id: string): Promise<RecurringRule> {
  checkUserId(userId);
  if (!idSchema.safeParse(id).success) throw new ServiceError("not_found");
  const [row] = await select().where(and(eq(recurringRules.userId, userId), eq(recurringRules.id, id)));
  if (!row) throw new ServiceError("not_found");
  return toRule(row);
}

async function checkRefs(userId: string, v: { walletId: string; categoryId: string; type: RecordType }) {
  await assertOwnWallet(userId, v.walletId, true);
  await assertUsableCategory(userId, v.categoryId, v.type, true);
}

export async function createRecurring(userId: string, input: unknown): Promise<RecurringRule> {
  checkUserId(userId);
  const v = parse(ruleSchema, input);
  await checkRefs(userId, v);
  const [row] = await db()
    .insert(recurringRules)
    .values({ ...v, userId, nextIndex: 0, nextDate: v.startDate })
    .returning({ id: recurringRules.id });
  return getRecurring(userId, row.id);
}

/**
 * Changes a rule. Records already made stay as they are. A new start date or
 * frequency starts counting again from the first date not yet made.
 */
export async function updateRecurring(userId: string, id: string, input: unknown): Promise<RecurringRule> {
  checkUserId(userId);
  const v = parse(ruleSchema, input);
  const current = await getRecurring(userId, id);
  await checkRefs(userId, v);
  const restart = v.frequency !== current.frequency || v.startDate !== current.startDate;
  await db()
    .update(recurringRules)
    .set({
      ...v,
      ...(restart ? { nextIndex: 0, nextDate: v.startDate } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(recurringRules.userId, userId), eq(recurringRules.id, id)));
  return getRecurring(userId, id);
}

export async function setRecurringPaused(userId: string, id: string, paused: boolean): Promise<void> {
  checkUserId(userId);
  await getRecurring(userId, id);
  await db()
    .update(recurringRules)
    .set({ pausedAt: paused ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(recurringRules.userId, userId), eq(recurringRules.id, id)));
}

/** Deletes the rule. Records it already made stay. */
export async function deleteRecurring(userId: string, id: string): Promise<void> {
  checkUserId(userId);
  await getRecurring(userId, id);
  await db().delete(recurringRules).where(and(eq(recurringRules.userId, userId), eq(recurringRules.id, id)));
}

/**
 * Makes every record that is due up to the user's today. Safe to run twice
 * or at the same time: each date has its own client id, and a rule only
 * moves forward from the index it was read at.
 */
export async function runRecurringForUser(userId: string, now = new Date()): Promise<number> {
  checkUserId(userId);
  const settings = await getSettings(userId);
  const today = todayIn(settings.timezone, now);
  const due = await db()
    .select()
    .from(recurringRules)
    .where(
      and(eq(recurringRules.userId, userId), isNull(recurringRules.pausedAt), lte(recurringRules.nextDate, today)),
    );

  let created = 0;
  for (const rule of due) {
    let n = rule.nextIndex;
    let date = rule.nextDate;
    for (let i = 0; i < MAX_PER_RUN && date <= today && (!rule.endDate || date <= rule.endDate); i++) {
      try {
        await createTransaction(
          userId,
          {
            type: rule.type,
            amount: rule.currency === "KHR" ? rule.amount.replace(/\.0+$/, "") : rule.amount,
            currency: rule.currency,
            walletId: rule.walletId,
            categoryId: rule.categoryId,
            note: rule.note ?? undefined,
            date,
            clientId: `recurring:${rule.id}:${n}`,
          },
          "recurring",
        );
      } catch (error) {
        // The wallet or category was archived: pause the rule instead of failing every day
        if (error instanceof ServiceError) {
          await db()
            .update(recurringRules)
            .set({ pausedAt: now })
            .where(and(eq(recurringRules.userId, userId), eq(recurringRules.id, rule.id)));
          break;
        }
        throw error;
      }
      const next = occurrence(rule.startDate, rule.frequency as Frequency, n + 1);
      const moved = await db()
        .update(recurringRules)
        .set({ nextIndex: n + 1, nextDate: next })
        .where(and(eq(recurringRules.id, rule.id), eq(recurringRules.nextIndex, n)))
        .returning({ id: recurringRules.id });
      if (moved.length === 0) break; // Another run moved it already
      created++;
      n += 1;
      date = next;
    }
  }
  return created;
}

/** The daily job: every user who has something due in their own time zone. */
export async function runAllRecurring(now = new Date()): Promise<number> {
  const users = await rows<{ userId: string }>(sql`
    select distinct r.user_id as "userId"
    from recurring_rules r
    join user_settings s on s.user_id = r.user_id
    where r.paused_at is null
      and r.next_date <= (${now.toISOString()}::timestamptz at time zone s.timezone)::date
      and (r.end_date is null or r.next_date <= r.end_date)`);
  let created = 0;
  for (const { userId } of users) {
    try {
      created += await runRecurringForUser(userId, now);
    } catch (error) {
      reportError(error, { where: "recurring-job" });
    }
  }
  return created;
}
