import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db, rows } from "../db";
import { setupTestDb, SYSTEM } from "../test/db";
import { purgeDeletedRecords } from "./retention";
import { ensureUserSetup } from "./settings";
import { createTransaction, deleteTransaction, getTransaction, restoreTransaction } from "./transactions";
import { createTransfer, deleteTransfer } from "./transfers";
import { createWallet, listWallets } from "./wallets";

let userId: string;
let walletId: string;

beforeAll(async () => {
  const { newUser } = await setupTestDb();
  userId = await newUser();
  await ensureUserSetup(userId, "en");
  [{ id: walletId }] = await listWallets(userId);
});

const add = (note: string) =>
  createTransaction(userId, { type: "expense", amount: "1000", currency: "KHR", walletId, categoryId: SYSTEM.food, date: "2026-12-01", note });

/** Sets when a row was deleted, as if it happened `days` ago. */
async function deletedDaysAgo(table: "transactions" | "transfers", id: string, days: number, now: Date) {
  const at = new Date(now.getTime() - days * 86_400_000).toISOString();
  await db().execute(sql.raw(`update ${table} set deleted_at = '${at}' where id = '${id}'`));
}

describe("deleted records are kept 30 days, then removed for good", () => {
  it("removes records and transfers deleted more than 30 days ago only", async () => {
    const now = new Date("2027-02-01T00:00:00Z");
    const old = await add("old");
    const recent = await add("recent");
    const kept = await add("kept");
    await deleteTransaction(userId, old.id);
    await deleteTransaction(userId, recent.id);
    await deletedDaysAgo("transactions", old.id, 31, now);
    await deletedDaysAgo("transactions", recent.id, 29, now);

    const bank = await createWallet(userId, { name: "Bank", kind: "bank", openingUsd: "10" });
    const transfer = await createTransfer(userId, {
      fromWalletId: bank.id, fromCurrency: "USD", fromAmount: "1", toWalletId: walletId, toCurrency: "USD", date: "2026-12-01",
    });
    await deleteTransfer(userId, transfer.id);
    await deletedDaysAgo("transfers", transfer.id, 45, now);

    expect(await purgeDeletedRecords(now)).toEqual({ transactions: 1, transfers: 1 });

    const left = await rows<{ note: string }>(sql`select note from transactions where user_id = ${userId}::uuid order by note`);
    expect(left.map((r) => r.note)).toEqual(["kept", "recent"]);
    // Still restorable inside 30 days; untouched records stay
    await restoreTransaction(userId, recent.id);
    expect((await getTransaction(userId, kept.id)).note).toBe("kept");
    // Running again removes nothing more
    expect(await purgeDeletedRecords(now)).toEqual({ transactions: 0, transfers: 0 });
    vi.restoreAllMocks();
  });
});
