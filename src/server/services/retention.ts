import { and, isNotNull, lt } from "drizzle-orm";
import { db, schema } from "../db";

/** Deleted records can be restored for this many days, then they are removed for good. */
export const DELETED_RECORD_DAYS = 30;

/**
 * Permanently removes records and transfers that were deleted more than 30
 * days ago, for every user. Run by the daily job. Returns how many went.
 */
export async function purgeDeletedRecords(now = new Date()): Promise<{ transactions: number; transfers: number }> {
  const cutoff = new Date(now.getTime() - DELETED_RECORD_DAYS * 86_400_000);
  const { transactions, transfers } = schema;
  const t = await db()
    .delete(transactions)
    .where(and(isNotNull(transactions.deletedAt), lt(transactions.deletedAt, cutoff)))
    .returning({ id: transactions.id });
  const x = await db()
    .delete(transfers)
    .where(and(isNotNull(transfers.deletedAt), lt(transfers.deletedAt, cutoff)))
    .returning({ id: transfers.id });
  return { transactions: t.length, transfers: x.length };
}
