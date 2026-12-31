import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db, rows } from "../db";
import { setupTestDb } from "../test/db";
import { cleanupRateLimits, clientIp, hit } from "./rate-limit";

beforeAll(async () => {
  await setupTestDb();
});

const limit = { name: "test", max: 3, windowSeconds: 60 };
const t0 = new Date("2026-12-31T05:00:00Z");

describe("rate limits", () => {
  it("allows up to the limit in a window, then says when to retry", async () => {
    for (let i = 0; i < 3; i++) expect(await hit(limit, "1.2.3.4", t0)).toEqual({ ok: true });
    expect(await hit(limit, "1.2.3.4", new Date(t0.getTime() + 15_000))).toEqual({ ok: false, retryAfter: 45 });
    // Someone else is not affected, and the next window starts fresh
    expect(await hit(limit, "5.6.7.8", t0)).toEqual({ ok: true });
    expect(await hit(limit, "1.2.3.4", new Date(t0.getTime() + 60_000))).toEqual({ ok: true });
  });

  it("counts parallel tries correctly", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => hit(limit, "burst", t0)));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
  });

  it("treats emails the same whatever the case, and stores no plain IP or email", async () => {
    await hit(limit, "Dara@Example.com", t0);
    await hit(limit, "dara@example.com", t0);
    const stored = await rows<{ key: string; count: number }>(sql`select key, count from rate_limits`);
    expect(stored.some((r) => r.key.includes("1.2.3.4") || r.key.includes("example"))).toBe(false);
    expect(stored.some((r) => r.count === 2)).toBe(true);
  });

  it("removes old windows", async () => {
    await cleanupRateLimits(new Date(t0.getTime() + 2 * 86_400_000));
    expect(await rows(sql`select 1 from rate_limits`)).toEqual([]);
  });

  it("lets requests through (and logs) when the limiter itself fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await db().execute(sql`alter table rate_limits rename to rate_limits_gone`);
    try {
      expect(await hit(limit, "9.9.9.9", t0)).toEqual({ ok: true });
      expect(JSON.parse(spy.mock.calls[0][0] as string)).toMatchObject({ where: "rate-limit:test" });
    } finally {
      await db().execute(sql`alter table rate_limits_gone rename to rate_limits`);
      spy.mockRestore();
    }
  });

  it("reads the client IP from Vercel's headers", () => {
    expect(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "9.9.9.9, 10.0.0.1" } }))).toBe("9.9.9.9");
    expect(clientIp(new Request("http://x", { headers: { "x-real-ip": "8.8.8.8" } }))).toBe("8.8.8.8");
  });
});
