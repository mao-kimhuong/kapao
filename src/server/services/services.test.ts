import { beforeAll, describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/money";
import { todayIn } from "@/lib/dates";
import { setupTestDb, SYSTEM } from "../test/db";
import { exportCsv, deleteAllUserData, csvCell } from "./account";
import { createCategory, listCategories, removeCategory } from "./categories";
import { getReport, totals } from "./reports";
import { ensureUserSetup, getSettings, updateSettings } from "./settings";
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  restoreTransaction,
  updateTransaction,
} from "./transactions";
import { createTransfer, deleteTransfer } from "./transfers";
import { createWallet, getWallet, listWallets, removeWallet } from "./wallets";

let newUser: () => Promise<string>;

beforeAll(async () => {
  ({ newUser } = await setupTestDb());
});

async function freshUser() {
  const userId = await newUser();
  await ensureUserSetup(userId, "en");
  const [cash] = await listWallets(userId);
  return { userId, cash };
}

function record(walletId: string, extra: Record<string, unknown>) {
  return { type: "expense", currency: "KHR", categoryId: SYSTEM.food, date: "2026-12-31", walletId, ...extra };
}

describe("first login", () => {
  it("creates settings and one Cash wallet, once", async () => {
    const userId = await newUser();
    await ensureUserSetup(userId, "en");
    await ensureUserSetup(userId, "en");
    const settings = await getSettings(userId);
    expect(settings).toMatchObject({ mainCurrency: "USD", khrPerUsd: "4100.00", timezone: "Asia/Phnom_Penh" });
    const wallets = await listWallets(userId);
    expect(wallets).toHaveLength(1);
    expect(wallets[0]).toMatchObject({ name: "Cash", kind: "cash", balanceUsd: "0.00", balanceKhr: "0.00" });
  });
});

describe("sample check (rate 4,100)", () => {
  it("gives spent $16.00, left $44.00, ៛180,400", async () => {
    const { userId, cash } = await freshUser();
    await createTransaction(userId, record(cash.id, { amount: "12,300" }));
    await createTransaction(userId, record(cash.id, { amount: "20500", categoryId: SYSTEM.transport }));
    await createTransaction(userId, record(cash.id, { amount: "8.00", currency: "USD" }));
    await createTransaction(userId, record(cash.id, { amount: "60", currency: "USD", type: "income", categoryId: SYSTEM.work }));

    for (const [kind, period] of [["day", "2026-12-31"], ["month", "2026-12"], ["year", "2026"]] as const) {
      const report = await getReport(userId, kind, period);
      expect(formatMoney(report.totals.expenseUsd, "USD")).toBe("$16.00");
      expect(formatMoney(report.totals.incomeUsd, "USD")).toBe("$60.00");
      expect(formatMoney(report.totals.netUsd, "USD")).toBe("$44.00");
      expect(formatMoney(report.totals.netKhr, "KHR", { converted: true })).toBe("៛180,400");
      expect(report.totals.count).toBe(4);
    }

    const month = await getReport(userId, "month", "2026-12");
    expect(month.series).toHaveLength(1);
    expect(formatMoney(month.series[0].expenseUsd, "USD")).toBe("$16.00");
    expect(month.byCategory.map((c) => [c.nameEn, formatMoney(c.usd, "USD")])).toEqual([
      ["Food", "$11.00"],
      ["Transport", "$5.00"],
    ]);
    const year = await getReport(userId, "year", "2026");
    expect(year.series.map((p) => p.key)).toEqual(["2026-12"]);

    // Wallet balance keeps each currency separate
    const wallet = await getWallet(userId, cash.id);
    expect(wallet.balanceUsd).toBe("52.00");
    expect(wallet.balanceKhr).toBe("-32800.00");
  });
});

describe("rates", () => {
  it("keeps the old rate on old records when Settings changes", async () => {
    const { userId, cash } = await freshUser();
    await createTransaction(userId, record(cash.id, { amount: "41000" }));
    await updateSettings(userId, { khrPerUsd: "4000" });
    await createTransaction(userId, record(cash.id, { amount: "40000" }));

    const t = await totals(userId, "2026-12-31", "2026-12-31");
    // 41,000 / 4,100 = 10 and 40,000 / 4,000 = 10
    expect(formatMoney(t.expenseUsd, "USD")).toBe("$20.00");
    const { items } = await listTransactions(userId);
    expect(items.map((i) => i.khrPerUsd).sort()).toEqual(["4000.00", "4100.00"]);
  });

  it("sums unrounded and rounds only for display", async () => {
    const { userId, cash } = await freshUser();
    // 1,000 riel = $0.2439..., three of them = $0.7317... -> $0.73 (not 3 x $0.24 = $0.72)
    for (let i = 0; i < 3; i++) await createTransaction(userId, record(cash.id, { amount: "1000" }));
    const t = await totals(userId, "2026-12-31", "2026-12-31");
    expect(formatMoney(t.expenseUsd, "USD")).toBe("$0.73");
    expect(t.expenseKhr).toMatch(/^3000/);
  });

  it("refuses a bad rate", async () => {
    const { userId } = await freshUser();
    await expect(updateSettings(userId, { khrPerUsd: "0" })).rejects.toThrow("invalid");
    await expect(updateSettings(userId, { timezone: "Mars/Base" })).rejects.toThrow("invalid");
  });
});

describe("dates", () => {
  it("puts a record made at 17:00 UTC on the next Phnom Penh day", async () => {
    const { userId, cash } = await freshUser();
    const date = todayIn("Asia/Phnom_Penh", new Date("2026-12-31T17:00:00Z"));
    await createTransaction(userId, record(cash.id, { amount: "4100", date }));
    expect((await getReport(userId, "day", "2027-01-01")).totals.count).toBe(1);
    expect((await getReport(userId, "day", "2026-12-31")).totals.count).toBe(0);
    expect((await getReport(userId, "year", "2026")).totals.count).toBe(0);
  });

  it("handles 29 February in a leap year", async () => {
    const { userId, cash } = await freshUser();
    await createTransaction(userId, record(cash.id, { amount: "4100", date: "2028-02-29" }));
    const feb = await getReport(userId, "month", "2028-02");
    expect(feb.to).toBe("2028-02-29");
    expect(feb.totals.count).toBe(1);
    expect(feb.series[0].key).toBe("2028-02-29");
    await expect(createTransaction(userId, record(cash.id, { amount: "4100", date: "2027-02-29" }))).rejects.toThrow(
      "invalid",
    );
  });

  it("gives zeros for an empty month", async () => {
    const { userId } = await freshUser();
    const report = await getReport(userId, "month", "2026-06");
    expect(report.totals).toMatchObject({ count: 0, incomeUsd: "0", expenseUsd: "0", netKhr: "0" });
    expect(formatMoney(report.totals.netUsd, "USD")).toBe("$0.00");
    expect(report.series).toEqual([]);
    expect(report.byCategory).toEqual([]);
  });

  it("compares with the previous period", async () => {
    const { userId, cash } = await freshUser();
    await createTransaction(userId, record(cash.id, { amount: "4100", date: "2026-11-15" }));
    const dec = await getReport(userId, "month", "2026-12");
    expect(formatMoney(dec.previous.expenseUsd, "USD")).toBe("$1.00");
  });
});

describe("records", () => {
  it("validates amounts per currency", async () => {
    const { userId, cash } = await freshUser();
    await expect(createTransaction(userId, record(cash.id, { amount: "12.5" }))).rejects.toThrow("invalid");
    await expect(createTransaction(userId, record(cash.id, { amount: "0" }))).rejects.toThrow("invalid");
    await expect(createTransaction(userId, record(cash.id, { amount: "1.999", currency: "USD" }))).rejects.toThrow(
      "invalid",
    );
    await expect(createTransaction(userId, record(cash.id, { amount: "1", type: "income" }))).rejects.toThrow(
      "category_type",
    );
  });

  it("saves once for the same client id", async () => {
    const { userId, cash } = await freshUser();
    const input = record(cash.id, { amount: "5000", clientId: "tap-1234-abcd" });
    const a = await createTransaction(userId, input);
    const b = await createTransaction(userId, input);
    expect(b.id).toBe(a.id);
    expect((await listTransactions(userId)).items).toHaveLength(1);
  });

  it("deletes with undo and keeps the rate on edit", async () => {
    const { userId, cash } = await freshUser();
    const t = await createTransaction(userId, record(cash.id, { amount: "8200" }));
    await updateSettings(userId, { khrPerUsd: "4000" });
    const edited = await updateTransaction(userId, t.id, record(cash.id, { amount: "4100", note: "lunch" }));
    expect(edited).toMatchObject({ amount: "4100.00", khrPerUsd: "4100.00", note: "lunch" });

    await deleteTransaction(userId, t.id);
    expect((await totals(userId, "2026-12-31", "2026-12-31")).count).toBe(0);
    expect((await getWallet(userId, cash.id)).balanceKhr).toBe("0.00");
    await restoreTransaction(userId, t.id);
    expect((await totals(userId, "2026-12-31", "2026-12-31")).count).toBe(1);
  });

  it("filters, searches and loads more without gaps", async () => {
    const { userId, cash } = await freshUser();
    for (let i = 1; i <= 7; i++) {
      await createTransaction(userId, record(cash.id, { amount: String(i * 1000), date: `2026-12-0${i}`, note: `n${i}` }));
    }
    await createTransaction(userId, record(cash.id, { amount: "500", date: "2026-12-07", note: "100% coffee" }));
    await createTransaction(userId, record(cash.id, { amount: "10", currency: "USD", type: "income", categoryId: SYSTEM.salary }));

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listTransactions(userId, { limit: 3, cursor });
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toHaveLength(9);
    expect(new Set(seen).size).toBe(9);

    expect((await listTransactions(userId, { type: "income" })).items).toHaveLength(1);
    expect((await listTransactions(userId, { from: "2026-12-03", to: "2026-12-05" })).items).toHaveLength(3);
    expect((await listTransactions(userId, { q: "%" })).items.map((i) => i.note)).toEqual(["100% coffee"]);
    expect((await listTransactions(userId, { q: "food" })).items).toHaveLength(8);
    expect((await listTransactions(userId, { categoryId: SYSTEM.salary })).items).toHaveLength(1);
  });
});

describe("wallets and transfers", () => {
  it("moves money and changes dollars to riel; transfers are not income or expense", async () => {
    const { userId, cash } = await freshUser();
    const bank = await createWallet(userId, { name: "ABA", kind: "bank", openingUsd: "100", openingKhr: "" });
    await createTransfer(userId, {
      fromWalletId: bank.id, fromCurrency: "USD", fromAmount: "20",
      toWalletId: cash.id, toCurrency: "USD", date: "2026-12-31",
    });
    await createTransfer(userId, {
      fromWalletId: cash.id, fromCurrency: "USD", fromAmount: "10",
      toWalletId: cash.id, toCurrency: "KHR", toAmount: "40,500", date: "2026-12-31",
    });
    expect(await getWallet(userId, bank.id)).toMatchObject({ balanceUsd: "80.00", balanceKhr: "0.00" });
    expect(await getWallet(userId, cash.id)).toMatchObject({ balanceUsd: "10.00", balanceKhr: "40500.00" });
    expect((await totals(userId, "2026-01-01", "2026-12-31")).count).toBe(0);

    await expect(
      createTransfer(userId, {
        fromWalletId: cash.id, fromCurrency: "USD", fromAmount: "1",
        toWalletId: cash.id, toCurrency: "USD", date: "2026-12-31",
      }),
    ).rejects.toThrow("same_wallet");
  });

  it("archives a used wallet and deletes an unused one, never the last one", async () => {
    const { userId, cash } = await freshUser();
    await expect(removeWallet(userId, cash.id)).rejects.toThrow("last_wallet");
    const spare = await createWallet(userId, { name: "Spare", kind: "cash" });
    expect(await removeWallet(userId, spare.id)).toBe("deleted");
    const used = await createWallet(userId, { name: "Used", kind: "ewallet" });
    const t = await createTransfer(userId, {
      fromWalletId: cash.id, fromCurrency: "KHR", fromAmount: "1000",
      toWalletId: used.id, toCurrency: "KHR", date: "2026-12-31",
    });
    await deleteTransfer(userId, t.id);
    expect(await removeWallet(userId, used.id)).toBe("archived");
    expect((await listWallets(userId)).map((w) => w.name)).toEqual(["Cash"]);
    await expect(createTransaction(userId, record(used.id, { amount: "1000" }))).rejects.toThrow("wallet_not_found");
  });

  it("archives a used category", async () => {
    const { userId, cash } = await freshUser();
    const own = await createCategory(userId, { name: "Coffee", type: "expense", icon: "coffee" });
    await createTransaction(userId, record(cash.id, { amount: "4000", categoryId: own.id }));
    expect(await removeCategory(userId, own.id)).toBe("archived");
    expect((await listCategories(userId, { type: "expense" })).some((c) => c.id === own.id)).toBe(false);
    await expect(removeCategory(userId, SYSTEM.food)).rejects.toThrow("not_found");
  });
});

describe("export and account deletion", () => {
  it("exports CSV safely and deletes everything", async () => {
    const { userId, cash } = await freshUser();
    await createTransaction(userId, record(cash.id, { amount: "4100", note: "=HYPERLINK(\"x\")" }));
    const csv = await exportCsv(userId);
    expect(csv).toContain("2026-12-31,expense,4100.00,KHR,4100.00,Cash,Food,អាហារ,\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("-5")).toBe("'-5");

    await deleteAllUserData(userId);
    expect((await listTransactions(userId)).items).toHaveLength(0);
    expect(await listWallets(userId, { includeArchived: true })).toHaveLength(0);
  });
});
