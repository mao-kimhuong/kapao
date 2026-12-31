import { and, desc, eq, gte, ilike, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { CURRENCIES, parseAmount, type Currency } from "@/lib/money";
import { isValidDate } from "@/lib/dates";
import { db, schema } from "../db";
import { assertUsableCategory, RECORD_TYPES, type RecordType } from "./categories";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";
import { getSettings } from "./settings";
import { assertOwnWallet } from "./wallets";

const { transactions, categories, wallets } = schema;

export const SOURCES = ["web", "telegram", "recurring", "ai"] as const;
export type Source = (typeof SOURCES)[number];

export type Transaction = {
  id: string;
  type: RecordType;
  amount: string;
  currency: Currency;
  khrPerUsd: string;
  walletId: string;
  walletName: string;
  categoryId: string;
  categoryNameEn: string;
  categoryNameKm: string;
  categoryIcon: string;
  note: string | null;
  date: string;
  source: Source;
  createdAt: string;
  /** Who wrote it when it was not the owner (shared wallets), else null */
  createdBy: string | null;
};

const dateSchema = z.string().refine(isValidDate, "date");

const recordSchema = z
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
    date: dateSchema,
  })
  .transform((v, ctx) => {
    const amount = parseAmount(v.amount, v.currency);
    if (!amount) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "amount" });
      return z.NEVER;
    }
    return { ...v, amount };
  });

const createSchema = z.object({ clientId: z.string().min(8).max(64).optional() });

const selectColumns = {
  id: transactions.id,
  type: transactions.type,
  amount: transactions.amount,
  currency: transactions.currency,
  khrPerUsd: transactions.khrPerUsd,
  walletId: transactions.walletId,
  walletName: wallets.name,
  categoryId: transactions.categoryId,
  categoryNameEn: categories.nameEn,
  categoryNameKm: categories.nameKm,
  categoryIcon: categories.icon,
  note: transactions.note,
  date: transactions.date,
  source: transactions.source,
  createdBy: transactions.createdBy,
  // Exact Postgres text (microseconds) so the "load more" cursor never skips a row
  createdAt: sql<string>`${transactions.createdAt}::text`,
};

function toTransaction(row: Record<keyof typeof selectColumns, unknown>): Transaction {
  return row as Transaction;
}

function baseQuery() {
  return db()
    .select(selectColumns)
    .from(transactions)
    .innerJoin(wallets, and(eq(wallets.id, transactions.walletId), eq(wallets.userId, transactions.userId)))
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .$dynamic();
}

async function findOne(userId: string, id: string, deleted: boolean): Promise<Transaction> {
  if (!idSchema.safeParse(id).success) throw new ServiceError("not_found");
  const [row] = await baseQuery().where(
    and(
      eq(transactions.userId, userId),
      eq(transactions.id, id),
      deleted ? isNotNull(transactions.deletedAt) : isNull(transactions.deletedAt),
    ),
  );
  if (!row) throw new ServiceError("not_found");
  return toTransaction(row);
}

export async function getTransaction(userId: string, id: string): Promise<Transaction> {
  checkUserId(userId);
  return findOne(userId, id, false);
}

/**
 * Saves a record with today's rate from Settings. The same clientId twice
 * (a double tap or a retry) saves once and returns the first record.
 */
export async function createTransaction(
  userId: string,
  input: unknown,
  source: Source = "web",
  /** A member writing into the owner's shared wallet. Only the sharing service passes this. */
  createdBy?: string,
): Promise<Transaction> {
  checkUserId(userId);
  const values = parse(recordSchema, input);
  const { clientId } = parse(createSchema, input);
  await assertOwnWallet(userId, values.walletId, true);
  await assertUsableCategory(userId, values.categoryId, values.type, true);
  const settings = await getSettings(userId);

  const inserted = await db()
    .insert(transactions)
    .values({ ...values, userId, khrPerUsd: settings.khrPerUsd, source, clientId: clientId ?? null, createdBy: createdBy ?? null })
    .onConflictDoNothing({ target: [transactions.userId, transactions.clientId] })
    .returning({ id: transactions.id });

  if (inserted.length > 0) return findOne(userId, inserted[0].id, false);
  const [existing] = await db()
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.clientId, clientId ?? "")));
  if (!existing) throw new ServiceError("not_found");
  return getTransaction(userId, existing.id);
}

/** Edits a record. Its saved rate never changes. */
export async function updateTransaction(userId: string, id: string, input: unknown): Promise<Transaction> {
  checkUserId(userId);
  const values = parse(recordSchema, input);
  const current = await getTransaction(userId, id);
  // An archived wallet or category may stay on a record, but not be newly chosen
  await assertOwnWallet(userId, values.walletId, values.walletId !== current.walletId);
  await assertUsableCategory(userId, values.categoryId, values.type, values.categoryId !== current.categoryId);
  await db()
    .update(transactions)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(transactions.userId, userId), eq(transactions.id, id), isNull(transactions.deletedAt)));
  return getTransaction(userId, id);
}

/** Deletes a record so it can still be undone. */
export async function deleteTransaction(userId: string, id: string): Promise<void> {
  checkUserId(userId);
  await getTransaction(userId, id);
  await db()
    .update(transactions)
    .set({ deletedAt: new Date() })
    .where(and(eq(transactions.userId, userId), eq(transactions.id, id)));
}

export async function restoreTransaction(userId: string, id: string): Promise<Transaction> {
  checkUserId(userId);
  await findOne(userId, id, true);
  await db()
    .update(transactions)
    .set({ deletedAt: null })
    .where(and(eq(transactions.userId, userId), eq(transactions.id, id)));
  return getTransaction(userId, id);
}

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  type: z.enum(RECORD_TYPES).optional(),
  categoryId: idSchema.optional(),
  walletId: idSchema.optional(),
  cursor: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(100).default(30),
});

export type TransactionFilters = z.input<typeof listSchema>;

type Cursor = { date: string; createdAt: string; id: string };

function encodeCursor(t: Transaction): string {
  return Buffer.from(JSON.stringify({ date: t.date, createdAt: t.createdAt, id: t.id })).toString("base64url");
}

function decodeCursor(value: string): Cursor {
  try {
    const c = JSON.parse(Buffer.from(value, "base64url").toString()) as Cursor;
    if (!isValidDate(c.date) || !/^[\d\-: .+]{10,40}$/.test(c.createdAt) || !idSchema.safeParse(c.id).success) {
      throw new Error();
    }
    return c;
  } catch {
    throw new ServiceError("invalid", "cursor");
  }
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Newest first, filtered, 30 at a time. Pass `nextCursor` to load more. */
export async function listTransactions(
  userId: string,
  filters: TransactionFilters = {},
): Promise<{ items: Transaction[]; nextCursor: string | null }> {
  checkUserId(userId);
  const f = parse(listSchema, filters);
  const conditions = [eq(transactions.userId, userId), isNull(transactions.deletedAt)];
  if (f.from) conditions.push(gte(transactions.date, f.from));
  if (f.to) conditions.push(lte(transactions.date, f.to));
  if (f.type) conditions.push(eq(transactions.type, f.type));
  if (f.categoryId) conditions.push(eq(transactions.categoryId, f.categoryId));
  if (f.walletId) conditions.push(eq(transactions.walletId, f.walletId));
  if (f.q) {
    const pattern = `%${escapeLike(f.q)}%`;
    conditions.push(
      or(ilike(transactions.note, pattern), ilike(categories.nameEn, pattern), ilike(categories.nameKm, pattern))!,
    );
  }
  if (f.cursor) {
    const c = decodeCursor(f.cursor);
    conditions.push(
      sql`(${transactions.date}, ${transactions.createdAt}, ${transactions.id}) < (${c.date}::date, ${c.createdAt}::timestamptz, ${c.id}::uuid)`,
    );
  }
  const found = await baseQuery()
    .where(and(...conditions))
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
    .limit(f.limit + 1);
  const items = found.slice(0, f.limit).map((r) => toTransaction(r));
  const nextCursor = found.length > f.limit ? encodeCursor(items[items.length - 1]) : null;
  return { items, nextCursor };
}
