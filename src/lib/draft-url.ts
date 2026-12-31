import { isValidDate } from "./dates";
import { parseAmount, type Currency } from "./money";

export type DraftFields = {
  type: "income" | "expense";
  amount: string;
  currency: Currency;
  categoryId: string;
  note: string | null;
  date: string;
};

/** The Add screen address for a draft the user still has to confirm. */
export function draftHref(d: DraftFields): string {
  const q = new URLSearchParams({ type: d.type, amount: d.amount, currency: d.currency, category: d.categoryId, date: d.date, ai: "1" });
  if (d.note) q.set("note", d.note);
  return `/add?${q.toString()}`;
}

/** Reads a draft from the address. Anything odd is dropped; the server checks again on save. */
export function readDraft(params: Record<string, string | string[] | undefined>) {
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const currency: Currency = one("currency") === "USD" ? "USD" : "KHR";
  const amountRaw = one("amount");
  const amount = amountRaw && parseAmount(amountRaw, currency) ? amountRaw : undefined;
  const date = one("date");
  return {
    fromAi: one("ai") === "1",
    type: one("type") === "income" ? ("income" as const) : ("expense" as const),
    currency,
    amount,
    categoryId: one("category"),
    note: one("note")?.slice(0, 200),
    date: date && isValidDate(date) ? date : undefined,
  };
}
