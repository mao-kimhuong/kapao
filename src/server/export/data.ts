import { createTranslator } from "next-intl";
import en from "@/messages/en.json";
import km from "@/messages/km.json";
import type { Locale } from "../services/settings";
import { listTransactions, type Transaction, type TransactionFilters } from "../services/transactions";

export function exportTranslator(locale: Locale) {
  return createTranslator({ locale, messages: locale === "km" ? km : en });
}

/** Every record that matches, newest first, page by page. */
export async function allTransactions(userId: string, filters: TransactionFilters = {}): Promise<Transaction[]> {
  const items: Transaction[] = [];
  let cursor: string | undefined;
  do {
    const page = await listTransactions(userId, { ...filters, limit: 100, cursor });
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return items;
}
