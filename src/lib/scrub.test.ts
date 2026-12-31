import { describe, expect, it, vi } from "vitest";
import { reportError } from "@/server/report-error";
import { scrub, scrubStack } from "./scrub";

describe("scrub", () => {
  it("removes personal data from error texts", () => {
    const pg = 'new row for relation "transactions" violates check constraint "transactions_amount". Failing row contains (5f0c, 12300.00, KHR, lunch with Dara, 2026-12-31).';
    const out = scrub(pg);
    expect(out).not.toMatch(/12300|lunch|Dara|2026/);
    expect(out).toContain("violates check constraint");
    expect(scrub("User dara@example.com sent ៛12,300 for អាហារពេលព្រឹក")).toBe("User [email] sent [n] for [km]");
    expect(scrub("fetch https://api.telegram.org/bot123456:AAH-secret_token_value_here/getFile?x=1 failed")).not.toMatch(/AAH|123456|x=1/);
    expect(scrub("Key (user_id, client_id)=(abc, tap-123) already exists")).toBe("Key (…)=(…) already exists");
    expect(scrub("x".repeat(1000)).length).toBeLessThanOrEqual(300);
  });

  it("keeps only file and line from the stack", () => {
    const stack = "Error: boom\n    at run (/Users/someone/kapao/src/server/x.ts:10:5)\n    at y (file:///var/task/node_modules/next/dist/a.js:1:1)";
    expect(scrubStack(stack)).toEqual(["at run src/server/x.ts:10:5", "at y node_modules/next/dist/a.js:1:1"]);
  });
});

describe("reportError", () => {
  it("writes one JSON line without personal data", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(new Error('duplicate key "tap-abc" for dara@example.com, amount 4100'), { code: "23505" });
    reportError(err, { where: "server-action", path: "/km/edit/5f0c1234-1111-4222-8333-444455556666?note=secret" });
    const line = JSON.parse(spy.mock.calls[0][0] as string);
    expect(line).toMatchObject({ level: "error", where: "server-action", path: "/km/edit/:id", name: "Error" });
    expect(JSON.stringify(line)).not.toMatch(/dara|4100|tap-abc|secret/);
    spy.mockRestore();
  });
});
