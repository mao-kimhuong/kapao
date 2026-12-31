import { createHash, timingSafeEqual } from "node:crypto";
import type { Update } from "grammy/types";
import { cleanupTelegram, claimSummary, dueSummaries, forgetUpdate, markUpdateSeen } from "../services/telegram";
import { handleUpdate, reportText, type BotApi } from "./bot";
import { cleanupRateLimits, hit, LIMITS } from "../services/rate-limit";

/** Compares secrets in constant time. False when either is missing. */
export function secretMatches(given: string | null | undefined, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Telegram webhook. Refuses a wrong secret header, handles each update id
 * once, and lets Telegram retry when handling fails. Never logs message text.
 */
export async function handleWebhookRequest(
  request: Request,
  deps: { secret: string | undefined; api: BotApi; now?: Date },
): Promise<Response> {
  if (!deps.secret) return Response.json({ error: "not_configured" }, { status: 503 });
  if (!secretMatches(request.headers.get("x-telegram-bot-api-secret-token"), deps.secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let update: Update;
  try {
    update = (await request.json()) as Update;
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  if (!Number.isSafeInteger(update?.update_id)) return Response.json({ error: "bad_request" }, { status: 400 });

  if (!(await markUpdateSeen(update.update_id))) return Response.json({ ok: true, repeat: true });
  // Too many messages from one Telegram account: skip quietly (Telegram must not retry)
  const fromId = update.message?.from?.id ?? update.callback_query?.from.id;
  if (fromId !== undefined && !(await hit(LIMITS.telegram, `tg:${fromId}`)).ok) {
    return Response.json({ ok: true, limited: true });
  }
  try {
    await handleUpdate(deps.api, update, deps.now);
  } catch (error) {
    await forgetUpdate(update.update_id);
    console.error("telegram update failed:", error instanceof Error ? error.name : "unknown");
    return Response.json({ error: "failed" }, { status: 500 });
  }
  return Response.json({ ok: true });
}

/** Sends the daily summary to everyone who turned it on. Safe to run twice. */
export async function sendDailySummaries(api: BotApi, now = new Date()): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (const link of await dueSummaries(now)) {
    if (!(await claimSummary(link.userId, link.today))) continue;
    try {
      await api.sendMessage(link.chatId, await reportText(link.userId, link.locale, "day", now, "summary"));
      sent++;
    } catch (error) {
      // For example the user blocked the bot. Only the kind of error is logged.
      failed++;
      console.error("telegram summary failed:", error instanceof Error ? error.name : "unknown");
    }
  }
  await cleanupTelegram(now);
  await cleanupRateLimits(now);
  return { sent, failed };
}

export async function handleCronRequest(
  request: Request,
  deps: { secret: string | undefined; api: BotApi; now?: Date },
): Promise<Response> {
  if (!deps.secret) return Response.json({ error: "not_configured" }, { status: 503 });
  const auth = request.headers.get("authorization");
  if (!secretMatches(auth?.replace(/^Bearer /, ""), deps.secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json(await sendDailySummaries(deps.api, deps.now));
}
