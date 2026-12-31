import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb } from "../test/db";
import {
  addDebtPayment,
  createDebt,
  deleteDebt,
  deleteDebtPayment,
  getDebt,
  listDebtPayments,
  listDebts,
  updateDebt,
} from "./debts";
import { totals } from "./reports";
import { ensureUserSetup } from "./settings";
import { createWallet, getWallet, listWallets, removeWallet } from "./wallets";

let newUser: () => Promise<string>;
beforeAll(async () => {
  ({ newUser } = await setupTestDb());
});

async function user() {
  const userId = await newUser();
  await ensureUserSetup(userId, "en");
  const [cash] = await listWallets(userId);
  const bank = await createWallet(userId, { name: "Bank", kind: "bank", openingUsd: "500" });
  return { userId, cash, bank };
}

describe("debts", () => {
  it("lending moves money out, repayments move it back; never income or spending", async () => {
    const { userId, cash, bank } = await user();
    const loan = await createDebt(userId, {
      direction: "owed_to_me", person: "Dara", amount: "100", currency: "USD",
      walletId: bank.id, date: "2027-01-05", dueDate: "2027-03-01",
    });
    expect(loan).toMatchObject({ paid: "0", remaining: "100.00", walletName: "Bank" });
    expect((await getWallet(userId, bank.id)).balanceUsd).toBe("400.00");

    await addDebtPayment(userId, loan.id, { amount: "30", walletId: cash.id, date: "2027-02-01" });
    const after = await addDebtPayment(userId, loan.id, { amount: "20.50", walletId: bank.id, date: "2027-02-15" });
    expect(after).toMatchObject({ paid: "50.50", remaining: "49.50" });
    expect((await getWallet(userId, cash.id)).balanceUsd).toBe("30.00");
    expect((await getWallet(userId, bank.id)).balanceUsd).toBe("420.50");

    const t = await totals(userId, "2027-01-01", "2027-12-31");
    expect(t).toMatchObject({ count: 0, incomeUsd: "0", expenseUsd: "0" });
  });

  it("borrowing brings money in, paying back takes it out", async () => {
    const { userId, cash } = await user();
    const debt = await createDebt(userId, {
      direction: "i_owe", person: "Sister", amount: "400,000", currency: "KHR", walletId: cash.id, date: "2027-01-01",
    });
    expect((await getWallet(userId, cash.id)).balanceKhr).toBe("400000.00");
    await addDebtPayment(userId, debt.id, { amount: "100000", walletId: cash.id, date: "2027-01-20" });
    expect((await getWallet(userId, cash.id)).balanceKhr).toBe("300000.00");

    // Paying it all settles it; paying more is refused
    await expect(addDebtPayment(userId, debt.id, { amount: "300001", walletId: cash.id, date: "2027-02-01" })).rejects.toThrow("invalid");
    const settled = await addDebtPayment(userId, debt.id, { amount: "300000", walletId: cash.id, date: "2027-02-01" });
    expect(settled.remaining).toBe("0.00");
    expect((await getWallet(userId, cash.id)).balanceKhr).toBe("0.00");
  });

  it("checks currency rules, edits, and deletes with payments", async () => {
    const { userId, cash } = await user();
    const debt = await createDebt(userId, {
      direction: "i_owe", person: "Shop", amount: "50", currency: "USD", walletId: cash.id, date: "2027-01-01",
    });
    await expect(addDebtPayment(userId, debt.id, { amount: "1.234", walletId: cash.id, date: "2027-01-02" })).rejects.toThrow("invalid");
    await addDebtPayment(userId, debt.id, { amount: "20", walletId: cash.id, date: "2027-01-02" });
    const base = { direction: "i_owe", person: "Shop", currency: "USD", walletId: cash.id, date: "2027-01-01" };
    await expect(updateDebt(userId, debt.id, { ...base, amount: "19" })).rejects.toThrow("invalid");
    await expect(updateDebt(userId, debt.id, { ...base, amount: "80000", currency: "KHR" })).rejects.toThrow("invalid");
    expect((await updateDebt(userId, debt.id, { ...base, amount: "60", note: "tiles" })).remaining).toBe("40.00");

    const [payment] = await listDebtPayments(userId, debt.id);
    await deleteDebtPayment(userId, payment.id);
    expect((await getDebt(userId, debt.id)).paid).toBe("0");
    await addDebtPayment(userId, debt.id, { amount: "5", walletId: cash.id, date: "2027-01-03" });
    await deleteDebt(userId, debt.id);
    expect(await listDebts(userId)).toEqual([]);
    expect((await getWallet(userId, cash.id)).balanceUsd).toBe("0.00");
  });

  it("lists open debts first and keeps a used wallet (archived, not deleted)", async () => {
    const { userId, cash, bank } = await user();
    const a = await createDebt(userId, { direction: "i_owe", person: "A", amount: "10", currency: "USD", walletId: cash.id, date: "2027-01-01" });
    await createDebt(userId, { direction: "i_owe", person: "B", amount: "10", currency: "USD", walletId: cash.id, date: "2027-01-01", dueDate: "2027-02-01" });
    await addDebtPayment(userId, a.id, { amount: "10", walletId: cash.id, date: "2027-01-02" });
    expect((await listDebts(userId)).map((d) => d.person)).toEqual(["B", "A"]);
    await createDebt(userId, { direction: "owed_to_me", person: "C", amount: "1", currency: "USD", walletId: bank.id, date: "2027-01-01" });
    expect(await removeWallet(userId, bank.id)).toBe("archived");
  });

  it("another user cannot see, pay, change or delete a debt, or use another's wallet", async () => {
    const a = await user();
    const b = await user();
    const debt = await createDebt(a.userId, { direction: "owed_to_me", person: "Secret", amount: "10", currency: "USD", walletId: a.cash.id, date: "2027-01-01" });
    await addDebtPayment(a.userId, debt.id, { amount: "1", walletId: a.cash.id, date: "2027-01-02" });
    const [payment] = await listDebtPayments(a.userId, debt.id);

    expect(await listDebts(b.userId)).toEqual([]);
    await expect(getDebt(b.userId, debt.id)).rejects.toThrow("not_found");
    await expect(listDebtPayments(b.userId, debt.id)).rejects.toThrow("not_found");
    await expect(addDebtPayment(b.userId, debt.id, { amount: "1", walletId: b.cash.id, date: "2027-01-02" })).rejects.toThrow("not_found");
    await expect(deleteDebtPayment(b.userId, payment.id)).rejects.toThrow("not_found");
    await expect(deleteDebt(b.userId, debt.id)).rejects.toThrow("not_found");
    await expect(
      updateDebt(b.userId, debt.id, { direction: "i_owe", person: "x", amount: "1", currency: "USD", walletId: b.cash.id, date: "2027-01-01" }),
    ).rejects.toThrow("not_found");
    await expect(
      createDebt(b.userId, { direction: "i_owe", person: "x", amount: "1", currency: "USD", walletId: a.cash.id, date: "2027-01-01" }),
    ).rejects.toThrow("wallet_not_found");
    await expect(addDebtPayment(a.userId, debt.id, { amount: "1", walletId: b.cash.id, date: "2027-01-02" })).rejects.toThrow("wallet_not_found");
    expect((await getDebt(a.userId, debt.id)).remaining).toBe("9.00");
  });
});
