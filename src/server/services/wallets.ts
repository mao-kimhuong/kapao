import { and, asc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { parseAmount } from "@/lib/money";
import { db, rows, schema } from "../db";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";

const { wallets } = schema;

export const WALLET_KINDS = ["cash", "bank", "ewallet"] as const;
export type WalletKind = (typeof WALLET_KINDS)[number];

export type Wallet = {
  id: string;
  name: string;
  kind: WalletKind;
  openingUsd: string;
  openingKhr: string;
  archived: boolean;
  balanceUsd: string;
  balanceKhr: string;
};

/**
 * Balance per currency, in SQL: opening + income - expense
 * + transfers in - transfers out + money borrowed - money lent
 * + repayments received - repayments made. Deleted rows are skipped.
 */
function balance(currency: "USD" | "KHR"): SQL<string> {
  // Written out with the table name: Drizzle leaves it off in one-table
  // selects, and inside the subqueries "user_id" would then mean t.user_id.
  const opening = sql.raw(currency === "USD" ? `"wallets"."opening_usd"` : `"wallets"."opening_khr"`);
  const wUser = sql.raw(`"wallets"."user_id"`);
  const wId = sql.raw(`"wallets"."id"`);
  return sql<string>`(${opening}
    + coalesce((select sum(case when t.type = 'income' then t.amount else -t.amount end)
        from transactions t
        where t.user_id = ${wUser} and t.wallet_id = ${wId}
          and t.currency = ${currency} and t.deleted_at is null), 0)
    + coalesce((select sum(x.to_amount) from transfers x
        where x.user_id = ${wUser} and x.to_wallet_id = ${wId}
          and x.to_currency = ${currency} and x.deleted_at is null), 0)
    - coalesce((select sum(x.from_amount) from transfers x
        where x.user_id = ${wUser} and x.from_wallet_id = ${wId}
          and x.from_currency = ${currency} and x.deleted_at is null), 0)
    + coalesce((select sum(case when d.direction = 'i_owe' then d.amount else -d.amount end) from debts d
        where d.user_id = ${wUser} and d.wallet_id = ${wId} and d.currency = ${currency}), 0)
    + coalesce((select sum(case when d.direction = 'owed_to_me' then p.amount else -p.amount end)
        from debt_payments p join debts d on d.id = p.debt_id and d.user_id = p.user_id
        where p.user_id = ${wUser} and p.wallet_id = ${wId} and d.currency = ${currency}), 0))::text`;
}

const walletColumns = {
  id: wallets.id,
  name: wallets.name,
  kind: wallets.kind,
  openingUsd: wallets.openingUsd,
  openingKhr: wallets.openingKhr,
  archivedAt: wallets.archivedAt,
  balanceUsd: balance("USD"),
  balanceKhr: balance("KHR"),
};

type WalletRow = {
  id: string;
  name: string;
  kind: string;
  openingUsd: string;
  openingKhr: string;
  archivedAt: Date | null;
  balanceUsd: string;
  balanceKhr: string;
};

function toWallet(row: WalletRow): Wallet {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind as WalletKind,
    openingUsd: row.openingUsd,
    openingKhr: row.openingKhr,
    archived: row.archivedAt !== null,
    balanceUsd: row.balanceUsd,
    balanceKhr: row.balanceKhr,
  };
}

export async function listWallets(
  userId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<Wallet[]> {
  checkUserId(userId);
  const found = await db()
    .select(walletColumns)
    .from(wallets)
    .where(and(eq(wallets.userId, userId), opts.includeArchived ? undefined : isNull(wallets.archivedAt)))
    .orderBy(asc(wallets.createdAt), asc(wallets.id));
  return found.map(toWallet);
}

export async function getWallet(userId: string, walletId: string): Promise<Wallet> {
  checkUserId(userId);
  if (!idSchema.safeParse(walletId).success) throw new ServiceError("not_found");
  const [row] = await db()
    .select(walletColumns)
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.id, walletId)));
  if (!row) throw new ServiceError("not_found");
  return toWallet(row);
}

/** Throws unless the wallet belongs to the user (and is active, if asked). */
export async function assertOwnWallet(userId: string, walletId: string, mustBeActive: boolean): Promise<void> {
  if (!idSchema.safeParse(walletId).success) throw new ServiceError("wallet_not_found");
  const [row] = await db()
    .select({ archivedAt: wallets.archivedAt })
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.id, walletId)));
  if (!row || (mustBeActive && row.archivedAt !== null)) throw new ServiceError("wallet_not_found");
}

const opening = (currency: "USD" | "KHR") =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === "" || /^0+(\.0*)?$/.test(v.trim())) return "0";
      const parsed = parseAmount(v, currency);
      if (!parsed) ctx.addIssue({ code: "custom", message: "amount" });
      return parsed ?? "0";
    });

const walletSchema = z.object({
  name: z.string().trim().min(1).max(40),
  kind: z.enum(WALLET_KINDS),
  openingUsd: opening("USD"),
  openingKhr: opening("KHR"),
});

export async function createWallet(userId: string, input: unknown): Promise<Wallet> {
  checkUserId(userId);
  const values = parse(walletSchema, input);
  const [row] = await db()
    .insert(wallets)
    .values({ ...values, userId })
    .returning({ id: wallets.id });
  return getWallet(userId, row.id);
}

export async function updateWallet(userId: string, walletId: string, input: unknown): Promise<Wallet> {
  checkUserId(userId);
  const values = parse(walletSchema, input);
  await getWallet(userId, walletId);
  await db()
    .update(wallets)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(wallets.userId, userId), eq(wallets.id, walletId)));
  return getWallet(userId, walletId);
}

export async function setWalletArchived(userId: string, walletId: string, archived: boolean): Promise<Wallet> {
  checkUserId(userId);
  const wallet = await getWallet(userId, walletId);
  if (archived && !wallet.archived) {
    const active = await listWallets(userId);
    if (active.length <= 1) throw new ServiceError("last_wallet");
  }
  await db()
    .update(wallets)
    .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(wallets.userId, userId), eq(wallets.id, walletId)));
  return getWallet(userId, walletId);
}

/**
 * Removes a wallet. A wallet with any records (even deleted ones that can
 * still be restored) is archived instead, never deleted.
 */
export async function removeWallet(userId: string, walletId: string): Promise<"deleted" | "archived"> {
  checkUserId(userId);
  const wallet = await getWallet(userId, walletId);
  const [used] = await rows<{ used: boolean }>(
    sql`select exists (select 1 from transactions where user_id = ${userId}::uuid and wallet_id = ${walletId}::uuid)
         or exists (select 1 from transfers where user_id = ${userId}::uuid
                    and (from_wallet_id = ${walletId}::uuid or to_wallet_id = ${walletId}::uuid))
         or exists (select 1 from recurring_rules where user_id = ${userId}::uuid and wallet_id = ${walletId}::uuid)
         or exists (select 1 from debts where user_id = ${userId}::uuid and wallet_id = ${walletId}::uuid)
         or exists (select 1 from debt_payments where user_id = ${userId}::uuid and wallet_id = ${walletId}::uuid) as used`,
  );
  if (used?.used) {
    if (!wallet.archived) await setWalletArchived(userId, walletId, true);
    return "archived";
  }
  if (!wallet.archived && (await listWallets(userId)).length <= 1) throw new ServiceError("last_wallet");
  await db().delete(wallets).where(and(eq(wallets.userId, userId), eq(wallets.id, walletId)));
  return "deleted";
}
