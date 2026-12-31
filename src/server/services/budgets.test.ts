import { beforeAll, describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/money";
import { setupTestDb, SYSTEM } from "../test/db";
import { budgetAlertFor, copyBudgets, listBudgets, removeBudget, setBudget } from "./budgets";
import { createCategory } from "./categories";
import { ensureUserSetup } from "./settings";
import { createTransaction, deleteTransaction } from "./transactions";
import { listWallets } from "./wallets";

let newUser: () => Promise<string>;
beforeAll(async () => {
  ({ newUser } = await setupTestDb());
});

async function user() {
  const userId = await newUser();
  await ensureUserSetup(userId, "en");
  const [wallet] = await listWallets(userId);
  const spend = (amount: string, currency: "USD" | "KHR", date = "2026-12-10", categoryId = SYSTEM.food) =>
    createTransaction(userId, { type: "expense", amount, currency, walletId: wallet.id, categoryId, date });
  return { userId, spend };
}

describe("budgets", () => {
  it("adds up both currencies with each record's rate and warns at 80% and 100%", async () => {
    const { userId, spend } = await user();
    await setBudget(userId, { categoryId: SYSTEM.food, month: "2026-12", amount: "10", currency: "USD" });

    await spend("12300", "KHR"); // $3.00
    let [b] = await listBudgets(userId, "2026-12");
    expect(formatMoney(b.spent, "USD")).toBe("$3.00");
    expect(b.status).toBe("ok");

    await spend("5", "USD"); // $8.00 = 80%
    [b] = await listBudgets(userId, "2026-12");
    expect(b.status).toBe("near");
    expect((await budgetAlertFor(userId, SYSTEM.food, "2026-12-31"))?.status).toBe("near");

    const t = await spend("8200", "KHR"); // $10.00 = 100%
    [b] = await listBudgets(userId, "2026-12");
    expect(b.status).toBe("over");

    await deleteTransaction(userId, t.id);
    expect((await listBudgets(userId, "2026-12"))[0].status).toBe("near");
  });

  it("counts only its month and its category, and works in riel", async () => {
    const { userId, spend } = await user();
    await setBudget(userId, { categoryId: SYSTEM.food, month: "2026-12", amount: "100,000", currency: "KHR" });
    await spend("10", "USD", "2026-12-31"); // ៛41,000
    await spend("50000", "KHR", "2026-11-30");
    await spend("50000", "KHR", "2027-01-01");
    await spend("50000", "KHR", "2026-12-15", SYSTEM.transport);
    const [b] = await listBudgets(userId, "2026-12");
    expect(b).toMatchObject({ amount: "100000.00", currency: "KHR", status: "ok" });
    expect(formatMoney(b.spent, "KHR")).toBe("៛41,000");
    expect(await budgetAlertFor(userId, SYSTEM.food, "2026-12-01")).toBeNull();
  });

  it("changes, copies to the next month and removes", async () => {
    const { userId } = await user();
    await setBudget(userId, { categoryId: SYSTEM.food, month: "2027-01", amount: "10", currency: "USD" });
    await setBudget(userId, { categoryId: SYSTEM.food, month: "2027-01", amount: "20", currency: "USD" });
    await setBudget(userId, { categoryId: SYSTEM.transport, month: "2027-01", amount: "5", currency: "USD" });
    expect((await listBudgets(userId, "2027-01")).map((b) => b.amount).sort()).toEqual(["20.00", "5.00"]);

    await setBudget(userId, { categoryId: SYSTEM.food, month: "2027-02", amount: "99", currency: "USD" });
    expect(await copyBudgets(userId, "2027-01", "2027-02")).toBe(1);
    expect(await copyBudgets(userId, "2027-01", "2027-02")).toBe(0);
    const feb = await listBudgets(userId, "2027-02");
    expect(feb.find((b) => b.categoryId === SYSTEM.food)?.amount).toBe("99.00");

    await removeBudget(userId, feb[0].id);
    expect(await listBudgets(userId, "2027-02")).toHaveLength(1);
  });

  it("refuses bad input, income categories and other users", async () => {
    const { userId } = await user();
    const other = await user();
    const bad = [
      { categoryId: SYSTEM.food, month: "2027-13", amount: "10", currency: "USD" },
      { categoryId: SYSTEM.food, month: "2027-01", amount: "0", currency: "USD" },
      { categoryId: SYSTEM.food, month: "2027-01", amount: "10.5", currency: "KHR" },
    ];
    for (const input of bad) await expect(setBudget(userId, input)).rejects.toThrow("invalid");
    await expect(
      setBudget(userId, { categoryId: SYSTEM.salary, month: "2027-01", amount: "10", currency: "USD" }),
    ).rejects.toThrow("category_type");

    const mine = await createCategory(userId, { name: "Mine", type: "expense" });
    await expect(
      setBudget(other.userId, { categoryId: mine.id, month: "2027-01", amount: "10", currency: "USD" }),
    ).rejects.toThrow("category_not_found");

    await setBudget(userId, { categoryId: SYSTEM.food, month: "2027-01", amount: "10", currency: "USD" });
    const [b] = await listBudgets(userId, "2027-01");
    expect(await listBudgets(other.userId, "2027-01")).toEqual([]);
    await expect(removeBudget(other.userId, b.id)).rejects.toThrow("not_found");
    expect(await listBudgets(userId, "2027-01")).toHaveLength(1);
  });
});
