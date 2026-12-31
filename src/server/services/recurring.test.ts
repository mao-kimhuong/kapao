import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, SYSTEM } from "../test/db";
import {
  createRecurring,
  deleteRecurring,
  getRecurring,
  listRecurring,
  runAllRecurring,
  runRecurringForUser,
  setRecurringPaused,
  updateRecurring,
} from "./recurring";
import { ensureUserSetup, updateSettings } from "./settings";
import { listTransactions } from "./transactions";
import { createWallet, listWallets, setWalletArchived } from "./wallets";

let newUser: () => Promise<string>;
beforeAll(async () => {
  ({ newUser } = await setupTestDb());
});

async function user() {
  const userId = await newUser();
  await ensureUserSetup(userId, "en");
  const [wallet] = await listWallets(userId);
  const rule = (extra: Record<string, unknown>) =>
    createRecurring(userId, {
      type: "expense", amount: "400", currency: "USD", walletId: wallet.id, categoryId: SYSTEM.food,
      frequency: "monthly", startDate: "2027-01-31", note: "Rent", ...extra,
    });
  const dates = async () => (await listTransactions(userId, { limit: 100 })).items.map((i) => i.date).sort();
  return { userId, wallet, rule, dates };
}

// Noon in Phnom Penh on a given day
const at = (day: string) => new Date(`${day}T05:00:00Z`);

describe("recurring records", () => {
  it("monthly on the 31st uses the last day of short months", async () => {
    const { userId, rule, dates } = await user();
    await rule({});
    expect(await runRecurringForUser(userId, at("2027-05-15"))).toBe(4);
    expect(await dates()).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    const [r] = await listRecurring(userId);
    expect(r.nextDate).toBe("2027-05-31");
    const { items } = await listTransactions(userId);
    expect(items.every((i) => i.source === "recurring" && i.note === "Rent")).toBe(true);
  });

  it("running the job twice creates nothing twice", async () => {
    const { userId, rule, dates } = await user();
    await rule({ frequency: "weekly", startDate: "2027-01-01" });
    const now = at("2027-01-22");
    await Promise.all([runRecurringForUser(userId, now), runRecurringForUser(userId, now)]);
    expect(await runRecurringForUser(userId, now)).toBe(0);
    expect(await runAllRecurring(now)).toBe(0);
    expect(await dates()).toEqual(["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22"]);
  });

  it("yearly on 29 February, and stops at the end date", async () => {
    const { userId, rule, dates } = await user();
    await rule({ frequency: "yearly", startDate: "2028-02-29", endDate: "2030-12-31" });
    await runRecurringForUser(userId, at("2033-01-01"));
    expect(await dates()).toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
    expect((await listRecurring(userId))[0].ended).toBe(true);
  });

  it("uses the user's own day: 17:00 UTC is already tomorrow in Phnom Penh", async () => {
    const { userId, rule, dates } = await user();
    await rule({ frequency: "monthly", startDate: "2027-03-01" });
    await runRecurringForUser(userId, new Date("2027-02-28T16:59:00Z"));
    expect(await dates()).toEqual([]);
    await runAllRecurring(new Date("2027-02-28T17:00:00Z"));
    expect(await dates()).toEqual(["2027-03-01"]);
  });

  it("pauses, resumes, edits and deletes; records already made stay", async () => {
    const { userId, rule, dates } = await user();
    const r = await rule({ startDate: "2027-01-10" });
    await setRecurringPaused(userId, r.id, true);
    expect(await runRecurringForUser(userId, at("2027-03-01"))).toBe(0);
    await setRecurringPaused(userId, r.id, false);
    expect(await runRecurringForUser(userId, at("2027-03-01"))).toBe(2);

    const edited = await updateRecurring(userId, r.id, {
      type: "expense", amount: "450", currency: "USD", walletId: r.walletId, categoryId: SYSTEM.home,
      frequency: "monthly", startDate: "2027-01-10",
    });
    expect(edited).toMatchObject({ amount: "450.00", nextDate: "2027-03-10" });
    await runRecurringForUser(userId, at("2027-03-10"));
    const amounts = (await listTransactions(userId)).items.map((i) => i.amount);
    expect(amounts).toEqual(["450.00", "400.00", "400.00"]);

    await deleteRecurring(userId, r.id);
    expect(await listRecurring(userId)).toEqual([]);
    expect(await dates()).toHaveLength(3);
  });

  it("pauses itself when its wallet is archived", async () => {
    const { userId, rule } = await user();
    const spare = await createWallet(userId, { name: "Spare", kind: "cash" });
    const r = await rule({ walletId: spare.id, startDate: "2027-01-01" });
    await setWalletArchived(userId, spare.id, true);
    expect(await runRecurringForUser(userId, at("2027-02-01"))).toBe(0);
    expect((await getRecurring(userId, r.id)).paused).toBe(true);
  });

  it("saves each record with the current rate", async () => {
    const { userId, rule } = await user();
    await updateSettings(userId, { khrPerUsd: "4050" });
    await rule({ currency: "KHR", amount: "40500", startDate: "2027-01-01" });
    await runRecurringForUser(userId, at("2027-01-01"));
    expect((await listTransactions(userId)).items[0]).toMatchObject({ amount: "40500.00", khrPerUsd: "4050.00" });
  });

  it("refuses bad input and other users", async () => {
    const { rule } = await user();
    const other = await user();
    await expect(rule({ frequency: "daily" })).rejects.toThrow("invalid");
    await expect(rule({ endDate: "2027-01-01" })).rejects.toThrow("invalid");
    await expect(rule({ walletId: other.wallet.id })).rejects.toThrow("wallet_not_found");
    await expect(rule({ type: "income" })).rejects.toThrow("category_type");

    const r = await rule({});
    await expect(getRecurring(other.userId, r.id)).rejects.toThrow("not_found");
    await expect(setRecurringPaused(other.userId, r.id, true)).rejects.toThrow("not_found");
    await expect(deleteRecurring(other.userId, r.id)).rejects.toThrow("not_found");
    expect(await listRecurring(other.userId)).toEqual([]);
    await runRecurringForUser(other.userId, at("2027-12-31"));
    expect((await listTransactions(other.userId)).items).toEqual([]);
  });
});

describe("wallets and categories used only by a rule", () => {
  it("are archived, not deleted", async () => {
    const { removeWallet } = await import("./wallets");
    const { createCategory, removeCategory } = await import("./categories");
    const { userId, rule } = await user();
    const spare = await createWallet(userId, { name: "Spare", kind: "cash" });
    const own = await createCategory(userId, { name: "Gym", type: "expense" });
    await rule({ walletId: spare.id, categoryId: own.id, startDate: "2030-01-01" });
    expect(await removeWallet(userId, spare.id)).toBe("archived");
    expect(await removeCategory(userId, own.id)).toBe("archived");
  });
});
