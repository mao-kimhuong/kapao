import { beforeAll, describe, expect, it } from "vitest";
import { authRateLimit } from "./auth-limits";
import { setupTestDb } from "./test/db";

beforeAll(async () => {
  await setupTestDb();
});

const post = (email: string, ip = "1.1.1.1") =>
  new Request("http://localhost/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ email, password: "x" }),
  });

describe("auth rate limits", () => {
  it("stops password guessing on one account after 8 tries in 15 minutes", async () => {
    for (let i = 0; i < 8; i++) expect(await authRateLimit(post("dara@example.com", `10.0.0.${i}`), ["sign-in", "email"])).toBeNull();
    const blocked = await authRateLimit(post("Dara@example.com", "10.0.0.99"), ["sign-in", "email"]);
    expect(blocked?.status).toBe(429);
    expect(Number(blocked?.headers.get("Retry-After"))).toBeGreaterThan(0);
    // The request body is still readable for Neon Auth afterwards
    const req = post("someone@example.com", "2.2.2.2");
    await authRateLimit(req, ["sign-in", "email"]);
    expect(((await req.json()) as { email: string }).email).toBe("someone@example.com");
  });

  it("stops one IP after 30 tries across accounts", async () => {
    let status = 0;
    for (let i = 0; i < 31; i++) {
      const r = await authRateLimit(post(`user${i}@example.com`, "3.3.3.3"), ["sign-in", "email"]);
      status = r?.status ?? 200;
    }
    expect(status).toBe(429);
  });

  it("limits password reset emails per address, and leaves other routes alone", async () => {
    const reset = (ip: string) =>
      new Request("http://localhost/api/auth/request-password-reset", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
        body: JSON.stringify({ email: "reset@example.com" }),
      });
    for (let i = 0; i < 4; i++) expect(await authRateLimit(reset(`4.4.4.${i}`), ["request-password-reset"])).toBeNull();
    expect((await authRateLimit(reset("4.4.4.9"), ["request-password-reset"]))?.status).toBe(429);
    expect(await authRateLimit(new Request("http://localhost/api/auth/get-session"), ["get-session"])).toBeNull();
  });
});
