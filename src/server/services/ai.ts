import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { addDays, formatPeriod, isValidDate, isValidPeriod, monthName, shiftPeriod, todayIn } from "@/lib/dates";
import { formatTotal, otherCurrency, parseAmount, percentChange, percentOf, toLatinDigits, type Currency } from "@/lib/money";
import en from "@/messages/en.json";
import km from "@/messages/km.json";
import { aiProvider, type ExtractInput, type RawDraft, type SummaryFacts } from "../ai/provider";
import { db, schema } from "../db";
import { recordAiTokens, releaseAiUse, reserveAiUse, type AiKind } from "./ai-usage";
import { listBudgets } from "./budgets";
import { listCategories, type Category } from "./categories";
import { checkUserId, ServiceError } from "./errors";
import { getReport } from "./reports";
import { getSettings, type Locale } from "./settings";
import { reportError } from "../report-error";

const { aiSummaries } = schema;

/** A draft record for the user to check. Nothing is saved until they confirm. */
export type AiDraft = {
  type: "income" | "expense";
  amount: string;
  currency: Currency;
  categoryId: string;
  note: string | null;
  date: string;
};

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/wav", "audio/aac"];
/** Images are made smaller in the browser first; this is the most the server accepts. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const MAX_TEXT_LENGTH = 500;

function categoryLabel(c: Category, locale: Locale): string {
  return locale === "km" ? `${c.nameKm} / ${c.nameEn}` : `${c.nameEn} / ${c.nameKm}`;
}

/**
 * Checks what the model answered, as if a user had typed it. Returns null when
 * there is no usable amount. The category falls back to Other; a missing or odd
 * date falls back to today.
 */
export function validateDraft(raw: RawDraft, categories: Category[], keys: Map<string, string>, today: string): AiDraft | null {
  if (!raw.found) return null;
  const type = raw.type === "income" ? "income" : "expense";
  const currency: Currency = raw.currency === "USD" ? "USD" : "KHR";
  const amount = parseAmount(toLatinDigits(String(raw.amount)), currency);
  if (!amount) return null;

  const chosen = categories.find((c) => c.id === keys.get(raw.category));
  const other = categories.find((c) => c.code === (type === "income" ? "other_income" : "other_expense"));
  const categoryId = chosen && chosen.type === type ? chosen.id : other?.id;
  if (!categoryId) return null;

  // Dates from a photo can be misread: keep only dates within the last year, up to tomorrow
  const date =
    raw.date && isValidDate(raw.date) && raw.date <= addDays(today, 1) && raw.date >= addDays(today, -366)
      ? raw.date
      : today;
  const note = raw.note.replace(/\s+/g, " ").trim().slice(0, 200) || null;
  return { type, amount, currency, categoryId, note, date };
}

/** Counts the use, calls the provider, and gives the use back if the provider fails. */
async function withUsage<T>(
  userId: string,
  kind: AiKind,
  now: Date,
  call: () => Promise<T & { inputTokens: number; outputTokens: number }>,
): Promise<T> {
  const usageId = await reserveAiUse(userId, kind, now);
  try {
    const result = await call();
    await recordAiTokens(userId, usageId, result.inputTokens, result.outputTokens);
    return result;
  } catch (error) {
    await releaseAiUse(userId, usageId);
    if (error instanceof ServiceError) throw error;
    // Only the kind of error: never the content
    reportError(error, { where: "ai" });
    throw new ServiceError("ai_failed");
  }
}

async function extract(userId: string, kind: AiKind, input: ExtractInput, now: Date): Promise<AiDraft> {
  checkUserId(userId);
  const settings = await getSettings(userId);
  const today = todayIn(settings.timezone, now);
  const categories = await listCategories(userId);
  const keys = new Map(categories.map((c, i) => [`c${i + 1}`, c.id]));
  const context = {
    today,
    categories: categories.map((c, i) => ({ key: `c${i + 1}`, name: categoryLabel(c, settings.locale), type: c.type })),
  };
  const provider = await aiProvider();
  const { draft } = await withUsage(userId, kind, now, () => provider.extractRecord(input, context));
  const checked = validateDraft(draft, categories, keys, today);
  if (!checked) throw new ServiceError("ai_unreadable");
  return checked;
}

/** "lunch with Dara 15,000 riel yesterday" into a draft. */
export async function draftFromText(userId: string, text: string, now = new Date()): Promise<AiDraft> {
  const clean = text.trim();
  if (!clean || clean.length > MAX_TEXT_LENGTH) throw new ServiceError("invalid", "text");
  return extract(userId, "text", { text: clean }, now);
}

/** A receipt photo into a draft. The photo is read in memory and never stored. */
export async function draftFromImage(
  userId: string,
  image: { mediaType: string; data: Uint8Array },
  now = new Date(),
): Promise<AiDraft> {
  const mediaType = IMAGE_TYPES.find((t) => t === image.mediaType);
  if (!mediaType || image.data.byteLength === 0 || image.data.byteLength > MAX_IMAGE_BYTES) {
    throw new ServiceError("invalid", "image");
  }
  return extract(userId, "receipt", { image: { mediaType, base64: Buffer.from(image.data).toString("base64") } }, now);
}

/**
 * A voice note into a draft: speech to text, then the same reading as text.
 * Counts as one use. The audio is never stored.
 */
export async function draftFromVoice(
  userId: string,
  audio: { mediaType: string; data: Uint8Array; filename: string },
  now = new Date(),
): Promise<AiDraft> {
  const baseType = audio.mediaType.split(";")[0];
  if (!AUDIO_TYPES.includes(baseType) || audio.data.byteLength === 0 || audio.data.byteLength > MAX_AUDIO_BYTES) {
    throw new ServiceError("invalid", "audio");
  }
  checkUserId(userId);
  const settings = await getSettings(userId);
  const today = todayIn(settings.timezone, now);
  const categories = await listCategories(userId);
  const keys = new Map(categories.map((c, i) => [`c${i + 1}`, c.id]));
  const context = {
    today,
    categories: categories.map((c, i) => ({ key: `c${i + 1}`, name: categoryLabel(c, settings.locale), type: c.type })),
  };
  const provider = await aiProvider();
  const { draft } = await withUsage(userId, "voice", now, async () => {
    const text = await provider.transcribe({ data: audio.data, filename: audio.filename, mediaType: baseType });
    if (!text.trim()) return { draft: { found: false } as RawDraft, inputTokens: 0, outputTokens: 0 };
    return provider.extractRecord({ text: text.slice(0, MAX_TEXT_LENGTH) }, context);
  });
  const checked = validateDraft(draft, categories, keys, today);
  if (!checked) throw new ServiceError("ai_unreadable");
  return checked;
}

// Monthly summary

/** The facts a summary may use. Every number in here comes from the SQL reports. */
export async function summaryFacts(userId: string, month: string, locale: Locale): Promise<SummaryFacts | null> {
  const settings = await getSettings(userId);
  const report = await getReport(userId, "month", month);
  if (report.totals.count === 0) return null;
  const main = settings.mainCurrency;
  const other = otherCurrency(main);
  const total = (usd: string, khr: string, c: Currency = main) => formatTotal({ usd, khr }, c);
  const t = report.totals;
  const spentKey = main === "USD" ? "expenseUsd" : "expenseKhr";
  const change = percentChange(t[spentKey], report.previous[spentKey], main);
  const prevMonth = shiftPeriod("month", month, -1);
  const budgets = await listBudgets(userId, month);
  const facts: SummaryFacts = {
    month: formatPeriod(locale, "month", month),
    records: String(t.count),
    income: `${total(t.incomeUsd, t.incomeKhr)} (${total(t.incomeUsd, t.incomeKhr, other)})`,
    spent: `${total(t.expenseUsd, t.expenseKhr)} (${total(t.expenseUsd, t.expenseKhr, other)})`,
    saved: `${total(t.netUsd, t.netKhr)} (${total(t.netUsd, t.netKhr, other)})`,
    topSpending: report.byCategory
      .slice(0, 3)
      .map((c) => `${locale === "km" ? c.nameKm : c.nameEn}: ${total(c.usd, c.khr)}`),
  };
  if (change !== null) {
    facts.spendingComparedWithPreviousMonth = `${change < 0 ? "less" : change > 0 ? "more" : "same"}: ${Math.abs(change)}% (${monthName(locale, Number(prevMonth.slice(5, 7)))})`;
  }
  const flagged = budgets.filter((b) => b.status !== "ok");
  if (flagged.length > 0) {
    facts.budgets = flagged.map(
      (b) => `${locale === "km" ? b.nameKm : b.nameEn}: ${percentOf(b.spent, b.amount)}% ${b.status === "over" ? "over budget" : "of budget used"}`,
    );
  }
  return facts;
}

/** Every number written in the text (Latin or Khmer digits), as digits only. */
function numbersIn(text: string): string[] {
  return (toLatinDigits(text).match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, ""));
}

/**
 * True when every number in the summary appears in the facts. This is how
 * "numbers come from SQL" is enforced: a summary with any other number is
 * not shown.
 */
export function numbersMatchFacts(text: string, facts: SummaryFacts): boolean {
  const allowed = new Set(numbersIn(JSON.stringify(facts)));
  return numbersIn(text).every((n) => allowed.has(n));
}

/** A plain summary built from the facts alone, used when the AI text fails the check. */
export function templateSummary(facts: SummaryFacts, locale: Locale): string {
  const m = (locale === "km" ? km : en).reports;
  const lines = [
    `${facts.month}: ${m.income} ${facts.income}, ${m.spent} ${facts.spent}, ${m.saved} ${facts.saved}.`,
  ];
  const top = facts.topSpending as string[];
  if (top.length > 0) lines.push(`${m.byCategory}: ${top.join(", ")}.`);
  return lines.join(" ");
}

function hashFacts(facts: SummaryFacts): string {
  return createHash("sha256").update(JSON.stringify(facts)).digest("hex");
}

export type MonthSummary = { text: string; aiWritten: boolean };

/**
 * A short summary of a month. Numbers come from SQL; the model only writes the
 * sentences. A summary for unchanged facts is reused and not counted again.
 */
export async function monthSummary(userId: string, month: string, locale: Locale, now = new Date()): Promise<MonthSummary | null> {
  checkUserId(userId);
  if (!isValidPeriod("month", month)) throw new ServiceError("invalid", "month");
  const facts = await summaryFacts(userId, month, locale);
  if (!facts) return null;
  const factsHash = hashFacts(facts);
  const [saved] = await db()
    .select()
    .from(aiSummaries)
    .where(and(eq(aiSummaries.userId, userId), eq(aiSummaries.month, month), eq(aiSummaries.locale, locale)));
  if (saved && saved.factsHash === factsHash) return { text: saved.text, aiWritten: true };

  const provider = await aiProvider();
  const { text } = await withUsage(userId, "summary", now, () => provider.writeSummary(facts, locale));
  if (!text || !numbersMatchFacts(text, facts)) {
    return { text: templateSummary(facts, locale), aiWritten: false };
  }
  await db()
    .insert(aiSummaries)
    .values({ userId, month, locale, factsHash, text })
    .onConflictDoUpdate({
      target: [aiSummaries.userId, aiSummaries.month, aiSummaries.locale],
      set: { factsHash, text, createdAt: now },
    });
  return { text, aiWritten: true };
}
