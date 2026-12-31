import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { db, rows, schema } from "../db";
import { reportError } from "../report-error";

export type Limit = { name: string; max: number; windowSeconds: number };

/** The limits Kapao uses. Generous for people, tight for scripts. */
export const LIMITS = {
  // Per IP address, across sign in, sign up and password emails
  authIp: { name: "auth-ip", max: 30, windowSeconds: 15 * 60 },
  // Per email address for sign in (stops password guessing on one account)
  signInEmail: { name: "signin-email", max: 8, windowSeconds: 15 * 60 },
  // Per email for password reset and verification emails
  emailSend: { name: "email-send", max: 4, windowSeconds: 60 * 60 },
  // Saving, editing and deleting in the app, per user
  writes: { name: "writes", max: 120, windowSeconds: 10 * 60 },
  // Messages to the Telegram bot, per Telegram account
  telegram: { name: "telegram", max: 60, windowSeconds: 10 * 60 },
  // Error reports from browsers, per IP
  clientErrors: { name: "client-errors", max: 20, windowSeconds: 10 * 60 },
} satisfies Record<string, Limit>;

/** Hashes what identifies a person (IP, email, user id) so it is never stored in plain text. */
function hashKey(limit: Limit, subject: string): string {
  const salt = process.env.RATE_LIMIT_SALT ?? process.env.NEON_AUTH_COOKIE_SECRET ?? "kapao";
  return `${limit.name}:${createHash("sha256").update(`${salt}:${subject.toLowerCase()}`).digest("hex").slice(0, 32)}`;
}

export type RateResult = { ok: true } | { ok: false; retryAfter: number };

/**
 * Counts one try in a fixed time window and says whether it is allowed.
 * One SQL statement, so parallel requests count correctly.
 */
export async function hit(limit: Limit, subject: string, now = new Date()): Promise<RateResult> {
  const windowMs = limit.windowSeconds * 1000;
  const start = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  try {
    const [row] = await rows<{ count: number }>(sql`
      insert into rate_limits (key, window_start, count)
      values (${hashKey(limit, subject)}, ${start.toISOString()}::timestamptz, 1)
      on conflict (key, window_start) do update set count = rate_limits.count + 1
      returning count`);
    if (Number(row.count) <= limit.max) return { ok: true };
    return { ok: false, retryAfter: Math.ceil((start.getTime() + windowMs - now.getTime()) / 1000) };
  } catch (error) {
    // A broken limiter (for example a missing table before migrations) must never
    // lock people out of signing in or saving. Log it and let the request through.
    reportError(error, { where: `rate-limit:${limit.name}` });
    return { ok: true };
  }
}

/** Removes old windows; run by the daily job. */
export async function cleanupRateLimits(now = new Date()): Promise<void> {
  await db().delete(schema.rateLimits).where(lt(schema.rateLimits.windowStart, new Date(now.getTime() - 86_400_000)));
}

/** The caller's IP as Vercel reports it. Only ever used hashed. */
export function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}
