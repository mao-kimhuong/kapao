import { and, eq, sql } from "drizzle-orm";
import { todayIn } from "@/lib/dates";
import { db, rows, schema } from "../db";
import { checkUserId, ServiceError } from "./errors";
import { getSettings } from "./settings";

const { aiUsage, userSettings } = schema;

export const AI_KINDS = ["text", "receipt", "voice", "summary"] as const;
export type AiKind = (typeof AI_KINDS)[number];

/** The global switch: AI runs only when AI_ENABLED=true and the provider key is set. */
export function aiEnabled(): boolean {
  return process.env.AI_ENABLED === "true" && Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Voice notes also need the speech-to-text key. */
export function voiceEnabled(): boolean {
  return aiEnabled() && Boolean(process.env.OPENAI_API_KEY);
}

export function aiMonthlyLimit(): number {
  const n = Number(process.env.AI_MONTHLY_LIMIT ?? 30);
  return Number.isInteger(n) && n >= 0 ? n : 30;
}

async function monthOf(userId: string, now: Date): Promise<string> {
  const settings = await getSettings(userId);
  return `${todayIn(settings.timezone, now).slice(0, 7)}-01`;
}

export type AiStatus = { enabled: boolean; voice: boolean; consented: boolean; used: number; limit: number; remaining: number };

export async function getAiStatus(userId: string, now = new Date()): Promise<AiStatus> {
  checkUserId(userId);
  const settings = await getSettings(userId);
  const month = await monthOf(userId, now);
  const [row] = await rows<{ used: number }>(
    sql`select count(*)::int as used from ai_usage where user_id = ${userId}::uuid and month = ${month}::date`,
  );
  const limit = aiMonthlyLimit();
  const used = Number(row?.used ?? 0);
  return {
    enabled: aiEnabled(),
    voice: voiceEnabled(),
    consented: settings.aiConsent,
    used,
    limit,
    remaining: Math.max(0, limit - used),
  };
}

/** The user agrees that what they send to the AI helper goes to an AI provider. */
export async function setAiConsent(userId: string, consent: boolean): Promise<void> {
  checkUserId(userId);
  await getSettings(userId);
  await db()
    .update(userSettings)
    .set({ aiConsentAt: consent ? new Date() : null, updatedAt: new Date() })
    .where(eq(userSettings.userId, userId));
}

/**
 * Counts one AI use before calling the provider. Refuses when AI is off, the
 * user has not agreed to the notice, or the month's limit is reached.
 */
export async function reserveAiUse(userId: string, kind: AiKind, now = new Date()): Promise<string> {
  checkUserId(userId);
  if (!aiEnabled() || (kind === "voice" && !voiceEnabled())) throw new ServiceError("ai_off");
  const settings = await getSettings(userId);
  if (!settings.aiConsent) throw new ServiceError("ai_consent");
  const month = await monthOf(userId, now);
  // Insert only while under the limit, in one statement
  const [row] = await rows<{ id: string }>(sql`
    insert into ai_usage (user_id, kind, month)
    select ${userId}::uuid, ${kind}, ${month}::date
    where (select count(*) from ai_usage where user_id = ${userId}::uuid and month = ${month}::date) < ${aiMonthlyLimit()}
    returning id`);
  if (!row) throw new ServiceError("ai_limit");
  return row.id;
}

/** Gives the use back when the provider failed, so errors do not eat the limit. */
export async function releaseAiUse(userId: string, usageId: string): Promise<void> {
  await db().delete(aiUsage).where(and(eq(aiUsage.userId, userId), eq(aiUsage.id, usageId)));
}

export async function recordAiTokens(userId: string, usageId: string, inputTokens: number, outputTokens: number): Promise<void> {
  await db()
    .update(aiUsage)
    .set({ inputTokens, outputTokens })
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.id, usageId)));
}
