import { and, asc, eq, isNull } from "drizzle-orm";
import { guardFormula } from "@/lib/spreadsheet";
import { db, schema } from "../db";
import { checkUserId } from "./errors";
import { removeUserFromSharing } from "./sharing";

const {
  transactions, transfers, categories, wallets, userSettings, telegramLinks, telegramLinkCodes, telegramDrafts, budgets, recurringRules, goals, debts, aiUsage, aiSummaries,
} = schema;

/** One CSV cell, quoted when needed and guarded against formula injection. */
export function csvCell(value: string | null): string {
  const text = guardFormula(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** All the user's records as CSV, oldest first. Amounts are exact. */
export async function exportCsv(userId: string): Promise<string> {
  checkUserId(userId);
  const found = await db()
    .select({
      date: transactions.date,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      khrPerUsd: transactions.khrPerUsd,
      wallet: wallets.name,
      categoryEn: categories.nameEn,
      categoryKm: categories.nameKm,
      note: transactions.note,
    })
    .from(transactions)
    .innerJoin(wallets, and(eq(wallets.id, transactions.walletId), eq(wallets.userId, transactions.userId)))
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt)))
    .orderBy(asc(transactions.date), asc(transactions.createdAt));
  const header = ["date", "type", "amount", "currency", "khr_per_usd", "wallet", "category_en", "category_km", "note"];
  const lines = found.map((r) =>
    [r.date, r.type, r.amount, r.currency, r.khrPerUsd, r.wallet, r.categoryEn, r.categoryKm, r.note]
      .map(csvCell)
      .join(","),
  );
  // BOM so Excel reads Khmer text as UTF-8
  return `﻿${[header.join(","), ...lines].join("\r\n")}\r\n`;
}

/**
 * Deletes every Kapao row of the user, in foreign key order. Safe to run
 * again if it stops half way. The login itself lives in Neon Auth.
 */
export async function deleteAllUserData(userId: string): Promise<void> {
  checkUserId(userId);
  await removeUserFromSharing(userId);
  await db().delete(telegramLinks).where(eq(telegramLinks.userId, userId));
  await db().delete(telegramLinkCodes).where(eq(telegramLinkCodes.userId, userId));
  await db().delete(telegramDrafts).where(eq(telegramDrafts.userId, userId));
  await db().delete(aiUsage).where(eq(aiUsage.userId, userId));
  await db().delete(aiSummaries).where(eq(aiSummaries.userId, userId));
  await db().delete(budgets).where(eq(budgets.userId, userId));
  await db().delete(recurringRules).where(eq(recurringRules.userId, userId));
  await db().delete(goals).where(eq(goals.userId, userId));
  await db().delete(debts).where(eq(debts.userId, userId));
  await db().delete(transactions).where(eq(transactions.userId, userId));
  await db().delete(transfers).where(eq(transfers.userId, userId));
  await db().delete(categories).where(eq(categories.userId, userId));
  await db().delete(wallets).where(eq(wallets.userId, userId));
  await db().delete(userSettings).where(eq(userSettings.userId, userId));
}
