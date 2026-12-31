import { and, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { CURRENCIES, parseAmount, type Currency } from "@/lib/money";
import { isValidDate } from "@/lib/dates";
import { db, schema } from "../db";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";
import { assertOwnWallet } from "./wallets";

const { transfers, wallets } = schema;
const fromWallet = alias(wallets, "from_wallet");
const toWallet = alias(wallets, "to_wallet");

export type Transfer = {
  id: string;
  fromWalletId: string;
  fromWalletName: string;
  fromCurrency: Currency;
  fromAmount: string;
  toWalletId: string;
  toWalletName: string;
  toCurrency: Currency;
  toAmount: string;
  date: string;
  note: string | null;
};

const transferSchema = z
  .object({
    fromWalletId: idSchema,
    fromCurrency: z.enum(CURRENCIES),
    fromAmount: z.string().max(32),
    toWalletId: idSchema,
    toCurrency: z.enum(CURRENCIES),
    // Empty when the currency does not change: the same amount arrives
    toAmount: z.string().max(32).optional(),
    date: z.string().refine(isValidDate),
    note: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((v) => (v ? v : null)),
    clientId: z.string().min(8).max(64).optional(),
  })
  .transform((v, ctx) => {
    const fromAmount = parseAmount(v.fromAmount, v.fromCurrency);
    const sameCurrency = v.fromCurrency === v.toCurrency;
    const toAmount = sameCurrency && !v.toAmount ? fromAmount : parseAmount(v.toAmount ?? "", v.toCurrency);
    if (!fromAmount) ctx.addIssue({ code: "custom", path: ["fromAmount"], message: "amount" });
    if (!toAmount) ctx.addIssue({ code: "custom", path: ["toAmount"], message: "amount" });
    if (!fromAmount || !toAmount) return z.NEVER;
    return { ...v, fromAmount, toAmount };
  });

const columns = {
  id: transfers.id,
  fromWalletId: transfers.fromWalletId,
  fromWalletName: fromWallet.name,
  fromCurrency: transfers.fromCurrency,
  fromAmount: transfers.fromAmount,
  toWalletId: transfers.toWalletId,
  toWalletName: toWallet.name,
  toCurrency: transfers.toCurrency,
  toAmount: transfers.toAmount,
  date: transfers.date,
  note: transfers.note,
};

function query() {
  return db()
    .select(columns)
    .from(transfers)
    .innerJoin(fromWallet, and(eq(fromWallet.id, transfers.fromWalletId), eq(fromWallet.userId, transfers.userId)))
    .innerJoin(toWallet, and(eq(toWallet.id, transfers.toWalletId), eq(toWallet.userId, transfers.userId)))
    .$dynamic();
}

async function findOne(userId: string, id: string, deleted: boolean): Promise<Transfer> {
  if (!idSchema.safeParse(id).success) throw new ServiceError("not_found");
  const [row] = await query().where(
    and(
      eq(transfers.userId, userId),
      eq(transfers.id, id),
      deleted ? isNotNull(transfers.deletedAt) : isNull(transfers.deletedAt),
    ),
  );
  if (!row) throw new ServiceError("not_found");
  return row as Transfer;
}

export async function getTransfer(userId: string, id: string): Promise<Transfer> {
  checkUserId(userId);
  return findOne(userId, id, false);
}

/** Moves money between wallets, or changes dollars to riel in one wallet. */
export async function createTransfer(userId: string, input: unknown): Promise<Transfer> {
  checkUserId(userId);
  const v = parse(transferSchema, input);
  if (v.fromWalletId === v.toWalletId && v.fromCurrency === v.toCurrency) {
    throw new ServiceError("same_wallet");
  }
  await assertOwnWallet(userId, v.fromWalletId, true);
  await assertOwnWallet(userId, v.toWalletId, true);
  const inserted = await db()
    .insert(transfers)
    .values({ ...v, userId, clientId: v.clientId ?? null })
    .onConflictDoNothing({ target: [transfers.userId, transfers.clientId] })
    .returning({ id: transfers.id });
  if (inserted.length > 0) return findOne(userId, inserted[0].id, false);
  const [existing] = await db()
    .select({ id: transfers.id })
    .from(transfers)
    .where(and(eq(transfers.userId, userId), eq(transfers.clientId, v.clientId ?? "")));
  if (!existing) throw new ServiceError("not_found");
  return getTransfer(userId, existing.id);
}

export async function listTransfers(
  userId: string,
  opts: { walletId?: string; limit?: number } = {},
): Promise<Transfer[]> {
  checkUserId(userId);
  if (opts.walletId && !idSchema.safeParse(opts.walletId).success) throw new ServiceError("invalid");
  const found = await query()
    .where(
      and(
        eq(transfers.userId, userId),
        isNull(transfers.deletedAt),
        opts.walletId
          ? or(eq(transfers.fromWalletId, opts.walletId), eq(transfers.toWalletId, opts.walletId))
          : undefined,
      ),
    )
    .orderBy(desc(transfers.date), desc(transfers.createdAt), desc(transfers.id))
    .limit(Math.min(opts.limit ?? 50, 200));
  return found as Transfer[];
}

export async function deleteTransfer(userId: string, id: string): Promise<void> {
  checkUserId(userId);
  await getTransfer(userId, id);
  await db()
    .update(transfers)
    .set({ deletedAt: new Date() })
    .where(and(eq(transfers.userId, userId), eq(transfers.id, id)));
}

export async function restoreTransfer(userId: string, id: string): Promise<Transfer> {
  checkUserId(userId);
  await findOne(userId, id, true);
  await db()
    .update(transfers)
    .set({ deletedAt: null, updatedAt: sql`now()` })
    .where(and(eq(transfers.userId, userId), eq(transfers.id, id)));
  return getTransfer(userId, id);
}
