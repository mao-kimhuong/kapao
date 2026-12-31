import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, SYSTEM } from "../test/db";
import { deleteAllUserData, exportCsv } from "./account";
import {
  createCategory,
  getCategory,
  listCategories,
  removeCategory,
  setCategoryArchived,
  updateCategory,
  type Category,
} from "./categories";
import { byCategory, getReport, series, totals } from "./reports";
import { ensureUserSetup, getSettings, updateSettings } from "./settings";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  listTransactions,
  restoreTransaction,
  updateTransaction,
  type Transaction,
} from "./transactions";
import { createTransfer, deleteTransfer, getTransfer, listTransfers, restoreTransfer, type Transfer } from "./transfers";
import {
  getWallet,
  listWallets,
  removeWallet,
  setWalletArchived,
  updateWallet,
  type Wallet,
} from "./wallets";
import { createWallet } from "./wallets";

// User A owns data. User B tries every service against it.
let a: string;
let b: string;
let walletA: Wallet;
let walletA2: Wallet;
let walletB: Wallet;
let categoryA: Category;
let recordA: Transaction;
let deletedRecordA: Transaction;
let transferA: Transfer;
let deletedTransferA: Transfer;

const DAY = "2026-12-31";

beforeAll(async () => {
  const { newUser } = await setupTestDb();
  a = await newUser();
  b = await newUser();
  await ensureUserSetup(a, "en");
  await ensureUserSetup(b, "en");
  [walletA] = await listWallets(a);
  [walletB] = await listWallets(b);
  walletA2 = await createWallet(a, { name: "A bank", kind: "bank", openingUsd: "50" });
  categoryA = await createCategory(a, { name: "A secret", type: "expense", icon: "gift" });
  recordA = await createTransaction(a, {
    type: "expense", amount: "12300", currency: "KHR", walletId: walletA.id,
    categoryId: categoryA.id, date: DAY, note: "private note",
  });
  deletedRecordA = await createTransaction(a, {
    type: "expense", amount: "4100", currency: "KHR", walletId: walletA.id, categoryId: SYSTEM.food, date: DAY,
  });
  await deleteTransaction(a, deletedRecordA.id);
  transferA = await createTransfer(a, {
    fromWalletId: walletA2.id, fromCurrency: "USD", fromAmount: "5", toWalletId: walletA.id, toCurrency: "USD", date: DAY,
  });
  deletedTransferA = await createTransfer(a, {
    fromWalletId: walletA2.id, fromCurrency: "USD", fromAmount: "1", toWalletId: walletA.id, toCurrency: "USD", date: DAY,
  });
  await deleteTransfer(a, deletedTransferA.id);
  await updateSettings(a, { khrPerUsd: "4000", mainCurrency: "KHR" });
});

const recordInput = (extra: Record<string, unknown> = {}) => ({
  type: "expense", amount: "1000", currency: "KHR", walletId: walletB.id, categoryId: SYSTEM.food, date: DAY, ...extra,
});

describe("user B cannot read user A's data", () => {
  it("records", async () => {
    await expect(getTransaction(b, recordA.id)).rejects.toThrow("not_found");
    expect((await listTransactions(b)).items).toEqual([]);
    expect((await listTransactions(b, { walletId: walletA.id })).items).toEqual([]);
    expect((await listTransactions(b, { categoryId: categoryA.id })).items).toEqual([]);
    expect((await listTransactions(b, { q: "private" })).items).toEqual([]);
  });

  it("wallets, categories, transfers and settings", async () => {
    await expect(getWallet(b, walletA.id)).rejects.toThrow("not_found");
    expect((await listWallets(b, { includeArchived: true })).map((w) => w.id)).toEqual([walletB.id]);
    await expect(getCategory(b, categoryA.id)).rejects.toThrow("not_found");
    expect((await listCategories(b, { includeArchived: true })).some((c) => c.id === categoryA.id)).toBe(false);
    await expect(getTransfer(b, transferA.id)).rejects.toThrow("not_found");
    expect(await listTransfers(b)).toEqual([]);
    expect(await listTransfers(b, { walletId: walletA.id })).toEqual([]);
    expect(await getSettings(b)).toMatchObject({ khrPerUsd: "4100.00", mainCurrency: "USD" });
  });

  it("reports and export", async () => {
    expect((await totals(b, "2000-01-01", "2100-12-31")).count).toBe(0);
    expect(await byCategory(b, "2000-01-01", "2100-12-31")).toEqual([]);
    expect(await series(b, "2026-01-01", "2026-12-31", "day")).toEqual([]);
    for (const [kind, period] of [["day", DAY], ["month", "2026-12"], ["year", "2026"]] as const) {
      expect((await getReport(b, kind, period)).totals.count).toBe(0);
    }
    const csv = await exportCsv(b);
    expect(csv).not.toContain("private note");
    expect(csv.trim().split("\r\n")).toHaveLength(1);
  });
});

describe("user B cannot change or delete user A's data", () => {
  it("records", async () => {
    await expect(updateTransaction(b, recordA.id, recordInput())).rejects.toThrow("not_found");
    await expect(deleteTransaction(b, recordA.id)).rejects.toThrow("not_found");
    await expect(restoreTransaction(b, deletedRecordA.id)).rejects.toThrow("not_found");
  });

  it("wallets", async () => {
    await expect(updateWallet(b, walletA.id, { name: "hacked", kind: "cash" })).rejects.toThrow("not_found");
    await expect(setWalletArchived(b, walletA.id, true)).rejects.toThrow("not_found");
    await expect(removeWallet(b, walletA2.id)).rejects.toThrow("not_found");
  });

  it("categories, including system ones", async () => {
    await expect(updateCategory(b, categoryA.id, { name: "hacked", icon: "circle" })).rejects.toThrow("not_found");
    await expect(setCategoryArchived(b, categoryA.id, true)).rejects.toThrow("not_found");
    await expect(removeCategory(b, categoryA.id)).rejects.toThrow("not_found");
    await expect(setCategoryArchived(b, SYSTEM.food, true)).rejects.toThrow("not_found");
    await expect(updateCategory(b, SYSTEM.food, { name: "hacked", icon: "circle" })).rejects.toThrow("not_found");
  });

  it("transfers", async () => {
    await expect(deleteTransfer(b, transferA.id)).rejects.toThrow("not_found");
    await expect(restoreTransfer(b, deletedTransferA.id)).rejects.toThrow("not_found");
  });

  it("deleting B's account leaves A untouched", async () => {
    const other = await createTransaction(b, recordInput());
    await deleteAllUserData(b);
    await expect(getTransaction(b, other.id)).rejects.toThrow("not_found");
    expect((await getTransaction(a, recordA.id)).note).toBe("private note");
    expect(await listWallets(a)).toHaveLength(2);
    expect((await getCategory(a, categoryA.id)).nameEn).toBe("A secret");
    await ensureUserSetup(b, "en");
    [walletB] = await listWallets(b);
  });
});

describe("user B cannot use user A's wallet or category in their own records", () => {
  it("records", async () => {
    await expect(createTransaction(b, recordInput({ walletId: walletA.id }))).rejects.toThrow("wallet_not_found");
    await expect(createTransaction(b, recordInput({ categoryId: categoryA.id }))).rejects.toThrow(
      "category_not_found",
    );
    const own = await createTransaction(b, recordInput());
    await expect(updateTransaction(b, own.id, recordInput({ walletId: walletA.id }))).rejects.toThrow(
      "wallet_not_found",
    );
    await expect(updateTransaction(b, own.id, recordInput({ categoryId: categoryA.id }))).rejects.toThrow(
      "category_not_found",
    );
  });

  it("transfers", async () => {
    const base = { fromCurrency: "USD", fromAmount: "1", toCurrency: "USD", date: DAY };
    await expect(createTransfer(b, { ...base, fromWalletId: walletA.id, toWalletId: walletB.id })).rejects.toThrow(
      "wallet_not_found",
    );
    await expect(createTransfer(b, { ...base, fromWalletId: walletB.id, toWalletId: walletA.id })).rejects.toThrow(
      "wallet_not_found",
    );
  });

  it("a reused client id only finds B's own record", async () => {
    await createTransaction(a, {
      type: "expense", amount: "100", currency: "KHR", walletId: walletA.id, categoryId: SYSTEM.food,
      date: DAY, clientId: "shared-client-id",
    });
    const mine = await createTransaction(b, recordInput({ clientId: "shared-client-id" }));
    expect(mine.walletId).toBe(walletB.id);
  });

  it("the database refuses a cross-user wallet even without the service check", async () => {
    const { db, schema } = await import("../db");
    await expect(
      db().insert(schema.transactions).values({
        userId: b, type: "expense", amount: "1", currency: "USD", khrPerUsd: "4100",
        walletId: walletA.id, categoryId: SYSTEM.food, date: DAY,
      }),
    ).rejects.toThrow();
  });
});

describe("A's data is still whole", () => {
  it("after all of B's attempts", async () => {
    const t = await getTransaction(a, recordA.id);
    expect(t).toMatchObject({ amount: "12300.00", walletId: walletA.id, categoryId: categoryA.id });
    expect((await getWallet(a, walletA.id)).name).toBe("Cash");
    expect((await getCategory(a, categoryA.id)).archived).toBe(false);
    expect(await listTransfers(a)).toHaveLength(1);
    expect(await getSettings(a)).toMatchObject({ khrPerUsd: "4000.00", mainCurrency: "KHR" });
  });

  it("services refuse ids that are not uuids", async () => {
    await expect(getTransaction("not-a-uuid", recordA.id)).rejects.toThrow("invalid");
    await expect(getTransaction(b, "1 or 1=1")).rejects.toThrow("not_found");
  });
});
