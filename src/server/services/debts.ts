import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { isValidDate } from "@/lib/dates";
import { CURRENCIES, parseAmount, toScaled, type Currency } from "@/lib/money";
import { db, rows, schema } from "../db";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";
import { assertOwnWallet } from "./wallets";

const { debts, debtPayments, wallets } = schema;

export const DEBT_DIRECTIONS = ["i_owe", "owed_to_me"] as const;
export type DebtDirection = (typeof DEBT_DIRECTIONS)[number];

export type Debt = {
  id: string;
  direction: DebtDirection;
  person: string;
  amount: string;
  currency: Currency;
  walletId: string;
  walletName: string;
  date: string;
  dueDate: string | null;
  note: string | null;
  /** Paid so far and still owed, from SQL */
  paid: string;
  remaining: string;
};

export type DebtPayment = { id: string; amount: string; walletName: string; date: string; note: string | null };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isValidDate(v));

const debtSchema = z
  .object({
    direction: z.enum(DEBT_DIRECTIONS),
    person: z.string().trim().min(1).max(60),
    amount: z.string().max(32),
    currency: z.enum(CURRENCIES),
    walletId: idSchema,
    date: z.string().refine(isValidDate),
    dueDate: optionalDate,
    note: optionalText(200),
  })
  .transform((v, ctx) => {
    const amount = parseAmount(v.amount, v.currency);
    if (!amount) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "amount" });
      return z.NEVER;
    }
    return { ...v, amount };
  });

function debtQuery(userId: string, where: ReturnType<typeof sql>) {
  return rows<Debt>(sql`
    select d.id, d.direction, d.person, d.amount, d.currency, d.wallet_id as "walletId", w.name as "walletName",
      to_char(d.date, 'YYYY-MM-DD') as date, to_char(d.due_date, 'YYYY-MM-DD') as "dueDate", d.note,
      p.paid::text as paid, (d.amount - p.paid)::text as remaining
    from debts d
    join wallets w on w.id = d.wallet_id and w.user_id = d.user_id
    cross join lateral (
      select coalesce(sum(x.amount), 0) as paid from debt_payments x where x.user_id = d.user_id and x.debt_id = d.id
    ) p
    where d.user_id = ${userId}::uuid ${where}
    order by (d.amount - p.paid) = 0, d.due_date nulls last, d.date desc, d.created_at desc`);
}

/** Open debts first (soonest due first), then settled ones. */
export async function listDebts(userId: string): Promise<Debt[]> {
  checkUserId(userId);
  return debtQuery(userId, sql``);
}

export async function getDebt(userId: string, debtId: string): Promise<Debt> {
  checkUserId(userId);
  if (!idSchema.safeParse(debtId).success) throw new ServiceError("not_found");
  const [debt] = await debtQuery(userId, sql`and d.id = ${debtId}::uuid`);
  if (!debt) throw new ServiceError("not_found");
  return debt;
}

/** Records a loan. The money moves through the wallet at once. */
export async function createDebt(userId: string, input: unknown): Promise<Debt> {
  checkUserId(userId);
  const v = parse(debtSchema, input);
  await assertOwnWallet(userId, v.walletId, true);
  const [row] = await db().insert(debts).values({ ...v, userId }).returning({ id: debts.id });
  return getDebt(userId, row.id);
}

/** Changes a debt. The amount cannot go below what was already paid; the currency is fixed once paid. */
export async function updateDebt(userId: string, debtId: string, input: unknown): Promise<Debt> {
  checkUserId(userId);
  const v = parse(debtSchema, input);
  const current = await getDebt(userId, debtId);
  const hasPayments = toScaled(current.paid, 2) > 0n;
  if (hasPayments && (v.currency !== current.currency || toScaled(v.amount, 2) < toScaled(current.paid, 2))) {
    throw new ServiceError("invalid", "amount");
  }
  await assertOwnWallet(userId, v.walletId, v.walletId !== current.walletId);
  await db()
    .update(debts)
    .set({ ...v, updatedAt: new Date() })
    .where(and(eq(debts.userId, userId), eq(debts.id, debtId)));
  return getDebt(userId, debtId);
}

/** Deletes a debt and its payments; the wallet balances move back. */
export async function deleteDebt(userId: string, debtId: string): Promise<void> {
  checkUserId(userId);
  await getDebt(userId, debtId);
  await db().delete(debts).where(and(eq(debts.userId, userId), eq(debts.id, debtId)));
}

const paymentSchema = z.object({
  amount: z.string().max(32),
  walletId: idSchema,
  date: z.string().refine(isValidDate),
  note: optionalText(200),
});

/** A part payment: received (owed to me) or paid (I owe). Never more than what is left. */
export async function addDebtPayment(userId: string, debtId: string, input: unknown): Promise<Debt> {
  checkUserId(userId);
  const v = parse(paymentSchema, input);
  const debt = await getDebt(userId, debtId);
  const amount = parseAmount(v.amount, debt.currency);
  if (!amount || toScaled(amount, 2) > toScaled(debt.remaining, 2)) throw new ServiceError("invalid", "amount");
  await assertOwnWallet(userId, v.walletId, true);
  await db().insert(debtPayments).values({ ...v, amount, userId, debtId });
  return getDebt(userId, debtId);
}

export async function listDebtPayments(userId: string, debtId: string): Promise<DebtPayment[]> {
  checkUserId(userId);
  await getDebt(userId, debtId);
  const found = await db()
    .select({
      id: debtPayments.id,
      amount: debtPayments.amount,
      walletName: wallets.name,
      date: debtPayments.date,
      note: debtPayments.note,
    })
    .from(debtPayments)
    .innerJoin(wallets, and(eq(wallets.id, debtPayments.walletId), eq(wallets.userId, debtPayments.userId)))
    .where(and(eq(debtPayments.userId, userId), eq(debtPayments.debtId, debtId)))
    .orderBy(desc(debtPayments.date), desc(debtPayments.createdAt));
  return found;
}

export async function deleteDebtPayment(userId: string, paymentId: string): Promise<void> {
  checkUserId(userId);
  if (!idSchema.safeParse(paymentId).success) throw new ServiceError("not_found");
  const deleted = await db()
    .delete(debtPayments)
    .where(and(eq(debtPayments.userId, userId), eq(debtPayments.id, paymentId)))
    .returning({ id: debtPayments.id });
  if (deleted.length === 0) throw new ServiceError("not_found");
}
