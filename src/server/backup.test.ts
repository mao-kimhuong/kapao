import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { BACKUP_TABLES, compareDatabases, exportBackup, restoreBackup, type Query } from "./backup";
import { rows } from "./db";
import { setupTestDb, SYSTEM } from "./test/db";
import { setAiConsent, reserveAiUse } from "./services/ai-usage";
import { setBudget } from "./services/budgets";
import { createCategory } from "./services/categories";
import { addDebtPayment, createDebt } from "./services/debts";
import { addGoalDeposit, createGoal } from "./services/goals";
import { createRecurring } from "./services/recurring";
import { ensureUserSetup } from "./services/settings";
import { acceptInvite, createInvite } from "./services/sharing";
import { createDraft, createLinkCode, linkTelegram } from "./services/telegram";
import { createTransaction } from "./services/transactions";
import { createTransfer } from "./services/transfers";
import { createWallet, listWallets } from "./services/wallets";

let source: Query;
let client: PGlite;

beforeAll(async () => {
  const db = await setupTestDb();
  client = db.client;
  source = async (text, params) => (await client.query<Record<string, unknown>>(text, params)).rows;
  process.env.AI_ENABLED = "true";
  process.env.ANTHROPIC_API_KEY = "test";

  // Fill every table that is backed up, through the real services
  const a = await db.newUser();
  const b = await db.newUser();
  await ensureUserSetup(a, "km");
  await ensureUserSetup(b, "en");
  const [cash] = await listWallets(a);
  const bank = await createWallet(a, { name: "ABA", kind: "bank", openingUsd: "100.50" });
  const own = await createCategory(a, { name: "កាហ្វេ", type: "expense", icon: "coffee" });
  await createTransaction(a, { type: "expense", amount: "12300", currency: "KHR", walletId: cash.id, categoryId: own.id, date: "2026-12-31", note: "អាហារ \"quoted\" note, with comma" });
  await createTransaction(a, { type: "income", amount: "60.25", currency: "USD", walletId: bank.id, categoryId: SYSTEM.work, date: "2028-02-29" });
  await createTransfer(a, { fromWalletId: bank.id, fromCurrency: "USD", fromAmount: "10", toWalletId: cash.id, toCurrency: "KHR", toAmount: "41000", date: "2026-12-31" });
  await setBudget(a, { categoryId: SYSTEM.food, month: "2026-12", amount: "50", currency: "USD" });
  await createRecurring(a, { type: "expense", amount: "400", currency: "USD", walletId: bank.id, categoryId: SYSTEM.home, frequency: "monthly", startDate: "2030-01-31" });
  const goal = await createGoal(a, { name: "Moto", target: "1200", currency: "USD", deadline: "2027-12-31" });
  await addGoalDeposit(a, goal.id, { kind: "deposit", amount: "300", date: "2027-01-01" });
  const debt = await createDebt(a, { direction: "owed_to_me", person: "Dara", amount: "50", currency: "USD", walletId: bank.id, date: "2026-12-01", dueDate: "2027-01-01" });
  await addDebtPayment(a, debt.id, { amount: "20", walletId: cash.id, date: "2026-12-15" });
  const { code } = await createLinkCode(a);
  await linkTelegram({ code, telegramUserId: 123456789, chatId: 123456789 });
  await createLinkCode(a);
  await createDraft(a, { type: "expense", amount: "5", words: "coffee", date: "2026-12-31" });
  const { token } = await createInvite(a, bank.id, "viewer");
  await acceptInvite(b, token);
  await createInvite(a, bank.id, "editor");
  await setAiConsent(a, true);
  await reserveAiUse(a, "text");
  await client.query(`insert into ai_summaries (user_id, month, locale, facts_hash, text) values ($1, '2026-12', 'km', 'h', 'សង្ខេប')`, [a]);
});

describe("backup and restore", () => {
  it("restores every table exactly, with all of it filled", async () => {
    for (const table of BACKUP_TABLES) {
      const [count] = await rows<{ n: number }>(sql.raw(`select count(*)::int as n from ${table}`));
      expect(count.n, `${table} should have rows for this test`).toBeGreaterThan(0);
    }

    const backup = await exportBackup(source);
    // A backup survives being written to a file and read back
    const copy = JSON.parse(JSON.stringify(backup));

    const pg = new PGlite();
    await pg.exec(`create schema neon_auth; create table neon_auth."user" (id uuid primary key, name text not null default '', email text not null default '');`);
    await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
    const target: Query = async (text, params) => (await pg.query<Record<string, unknown>>(text, params)).rows;
    await restoreBackup(target, copy);

    const results = await compareDatabases(source, target);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(results.every((r) => r.rows > 0)).toBe(true);

    // The restored database works: balances are computed the same way
    const balance = `select name, opening_usd::text from wallets order by name`;
    expect(await target(balance)).toEqual(await source(balance));
    await pg.close();
  });

  it("notices a difference", async () => {
    const pg = new PGlite();
    await pg.exec(`create schema neon_auth; create table neon_auth."user" (id uuid primary key, name text not null default '', email text not null default '');`);
    await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
    const target: Query = async (text, params) => (await pg.query<Record<string, unknown>>(text, params)).rows;
    const backup = await exportBackup(source);
    backup.tables.transactions = backup.tables.transactions.slice(1);
    await restoreBackup(target, backup);
    const results = await compareDatabases(source, target);
    expect(results.find((r) => r.table === "transactions")?.ok).toBe(false);
    await pg.close();
  });
});
