import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db, rows, schema } from "../db";
import { checkUserId, idSchema } from "./errors";
import { getSettings, type Locale } from "./settings";

const { telegramLinks, telegramLinkCodes, telegramUpdates, telegramDrafts, transactions } = schema;

export const LINK_CODE_MINUTES = 10;
const DRAFT_MINUTES = 60;

export type TelegramLink = {
  userId: string;
  telegramUserId: number;
  chatId: number;
  summaryOn: boolean;
  locale: Locale;
};

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/**
 * A new one-time code for Settings > Connect Telegram: random, stored only
 * as a hash, valid for 10 minutes. Older unused codes of the user stop working.
 */
export async function createLinkCode(userId: string, now = new Date()): Promise<{ code: string; expiresAt: Date }> {
  checkUserId(userId);
  const code = randomBytes(24).toString("base64url");
  const expiresAt = new Date(now.getTime() + LINK_CODE_MINUTES * 60_000);
  await db()
    .update(telegramLinkCodes)
    .set({ usedAt: now })
    .where(and(eq(telegramLinkCodes.userId, userId), isNull(telegramLinkCodes.usedAt)));
  await db().insert(telegramLinkCodes).values({ userId, codeHash: hashCode(code), expiresAt });
  return { code, expiresAt };
}

export type LinkResult = { ok: true; userId: string; locale: Locale } | { ok: false; reason: "invalid" | "expired" };

/** Uses a code once to connect a Telegram account. A used or expired code fails. */
export async function linkTelegram(
  input: { code: string; telegramUserId: number; chatId: number },
  now = new Date(),
): Promise<LinkResult> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(input.code)) return { ok: false, reason: "invalid" };
  const hash = hashCode(input.code);
  // One statement, so two messages with the same code cannot both win
  const [claimed] = await db()
    .update(telegramLinkCodes)
    .set({ usedAt: now })
    .where(
      and(
        eq(telegramLinkCodes.codeHash, hash),
        isNull(telegramLinkCodes.usedAt),
        gt(telegramLinkCodes.expiresAt, now),
      ),
    )
    .returning({ userId: telegramLinkCodes.userId });
  if (!claimed) {
    const [known] = await db()
      .select({ id: telegramLinkCodes.id })
      .from(telegramLinkCodes)
      .where(eq(telegramLinkCodes.codeHash, hash));
    return { ok: false, reason: known ? "expired" : "invalid" };
  }

  const { userId } = claimed;
  const settings = await getSettings(userId);
  // A Telegram account belongs to one Kapao account: move it if it was elsewhere
  await db().delete(telegramLinks).where(eq(telegramLinks.telegramUserId, input.telegramUserId));
  await db()
    .insert(telegramLinks)
    .values({ userId, telegramUserId: input.telegramUserId, chatId: input.chatId, locale: settings.locale })
    .onConflictDoUpdate({
      target: telegramLinks.userId,
      set: { telegramUserId: input.telegramUserId, chatId: input.chatId, updatedAt: now },
    });
  return { ok: true, userId, locale: settings.locale };
}

function toLink(row: typeof telegramLinks.$inferSelect): TelegramLink {
  return {
    userId: row.userId,
    telegramUserId: row.telegramUserId,
    chatId: row.chatId,
    summaryOn: row.summaryOn,
    locale: row.locale as Locale,
  };
}

export async function getLinkByTelegramUser(telegramUserId: number): Promise<TelegramLink | null> {
  const [row] = await db().select().from(telegramLinks).where(eq(telegramLinks.telegramUserId, telegramUserId));
  return row ? toLink(row) : null;
}

export async function getLinkForUser(userId: string): Promise<TelegramLink | null> {
  checkUserId(userId);
  const [row] = await db().select().from(telegramLinks).where(eq(telegramLinks.userId, userId));
  return row ? toLink(row) : null;
}

export async function unlinkTelegram(userId: string): Promise<void> {
  checkUserId(userId);
  await db().delete(telegramLinks).where(eq(telegramLinks.userId, userId));
}

export async function setSummaryOn(userId: string, on: boolean): Promise<void> {
  checkUserId(userId);
  await db()
    .update(telegramLinks)
    .set({ summaryOn: on, updatedAt: new Date() })
    .where(eq(telegramLinks.userId, userId));
}

export async function setBotLocale(userId: string, locale: Locale): Promise<void> {
  checkUserId(userId);
  await db()
    .update(telegramLinks)
    .set({ locale, updatedAt: new Date() })
    .where(eq(telegramLinks.userId, userId));
}

/** True the first time an update id is seen, false for a repeat. */
export async function markUpdateSeen(updateId: number): Promise<boolean> {
  const inserted = await db()
    .insert(telegramUpdates)
    .values({ updateId })
    .onConflictDoNothing()
    .returning({ updateId: telegramUpdates.updateId });
  return inserted.length > 0;
}

/** Lets Telegram retry an update whose handling failed. */
export async function forgetUpdate(updateId: number): Promise<void> {
  await db().delete(telegramUpdates).where(eq(telegramUpdates.updateId, updateId));
}

export type Draft = {
  type: "income" | "expense";
  amount: string;
  words: string;
  date: string;
  /** Set for AI drafts, which arrive complete */
  currency?: "USD" | "KHR" | null;
  categoryId?: string | null;
  note?: string | null;
};

export async function createDraft(userId: string, draft: Draft, now = new Date()): Promise<string> {
  checkUserId(userId);
  const [row] = await db()
    .insert(telegramDrafts)
    .values({ ...draft, userId, expiresAt: new Date(now.getTime() + DRAFT_MINUTES * 60_000) })
    .returning({ id: telegramDrafts.id });
  return row.id;
}

/** Takes a draft once (deleting it). Null when it is gone, expired or not the user's. */
export async function takeDraft(userId: string, draftId: string, now = new Date()): Promise<Draft | null> {
  checkUserId(userId);
  if (!idSchema.safeParse(draftId).success) return null;
  const [row] = await db()
    .delete(telegramDrafts)
    .where(and(eq(telegramDrafts.userId, userId), eq(telegramDrafts.id, draftId)))
    .returning();
  if (!row || row.expiresAt <= now) return null;
  return {
    type: row.type as Draft["type"],
    amount: row.amount,
    words: row.words,
    date: row.date,
    currency: row.currency as Draft["currency"],
    categoryId: row.categoryId,
    note: row.note,
  };
}

/** The newest record saved from Telegram, for /undo. */
export async function lastTelegramRecordId(userId: string): Promise<string | null> {
  checkUserId(userId);
  const [row] = await db()
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(eq(transactions.userId, userId), eq(transactions.source, "telegram"), isNull(transactions.deletedAt)),
    )
    .orderBy(desc(transactions.createdAt))
    .limit(1);
  return row?.id ?? null;
}

/** Links that want a summary and have not had one for their own local today. */
export async function dueSummaries(now = new Date()): Promise<(TelegramLink & { today: string; timezone: string })[]> {
  const found = await rows<{
    userId: string;
    telegramUserId: string | number;
    chatId: string | number;
    locale: Locale;
    today: string;
    timezone: string;
  }>(sql`
    select l.user_id as "userId", l.telegram_user_id as "telegramUserId", l.chat_id as "chatId",
      l.locale, s.timezone,
      to_char((${now.toISOString()}::timestamptz at time zone s.timezone)::date, 'YYYY-MM-DD') as today
    from telegram_links l
    join user_settings s on s.user_id = l.user_id
    where l.summary_on
      and l.last_summary_date is distinct from (${now.toISOString()}::timestamptz at time zone s.timezone)::date`);
  return found.map((r) => ({
    ...r,
    telegramUserId: Number(r.telegramUserId),
    chatId: Number(r.chatId),
    summaryOn: true,
  }));
}

/** Claims today's summary for a user. Only the first caller gets true, so a second run sends nothing. */
export async function claimSummary(userId: string, today: string): Promise<boolean> {
  checkUserId(userId);
  const updated = await db()
    .update(telegramLinks)
    .set({ lastSummaryDate: today })
    .where(
      and(
        eq(telegramLinks.userId, userId),
        sql`${telegramLinks.lastSummaryDate} is distinct from ${today}::date`,
      ),
    )
    .returning({ userId: telegramLinks.userId });
  return updated.length > 0;
}

/** Removes old update ids and drafts; they are only needed for a short time. */
export async function cleanupTelegram(now = new Date()): Promise<void> {
  await db().delete(telegramUpdates).where(lt(telegramUpdates.receivedAt, new Date(now.getTime() - 7 * 86_400_000)));
  await db().delete(telegramDrafts).where(lt(telegramDrafts.expiresAt, now));
  await db().delete(telegramLinkCodes).where(lt(telegramLinkCodes.expiresAt, new Date(now.getTime() - 86_400_000)));
}
