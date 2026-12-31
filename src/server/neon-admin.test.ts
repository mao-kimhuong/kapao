import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteAuthUser } from "./neon-admin";

const id = "5f0c1234-1111-4222-8333-444455556666";
const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

describe("deleteAuthUser", () => {
  it("does nothing without the Neon keys", async () => {
    delete process.env.NEON_API_KEY;
    const fetchFn = vi.fn();
    expect(await deleteAuthUser(id, fetchFn)).toBe("not_configured");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("calls the branch auth endpoint with the API key", async () => {
    Object.assign(process.env, { NEON_API_KEY: "key", NEON_PROJECT_ID: "proj-1", NEON_BRANCH_ID: "br-2" });
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await deleteAuthUser(id, fetchFn as unknown as typeof fetch)).toBe("deleted");
    expect(fetchFn).toHaveBeenCalledWith(
      `https://console.neon.tech/api/v2/projects/proj-1/branches/br-2/auth/users/${id}`,
      expect.objectContaining({ method: "DELETE", headers: expect.objectContaining({ Authorization: "Bearer key" }) }),
    );
  });

  it("treats an already deleted login as done, and fails loudly otherwise", async () => {
    Object.assign(process.env, { NEON_API_KEY: "key", NEON_PROJECT_ID: "p", NEON_BRANCH_ID: "b" });
    expect(await deleteAuthUser(id, (async () => new Response(null, { status: 404 })) as typeof fetch)).toBe("deleted");
    await expect(deleteAuthUser(id, (async () => new Response(null, { status: 401 })) as typeof fetch)).rejects.toThrow(
      "neon_auth_delete_failed",
    );
    await expect(deleteAuthUser("not-a-uuid")).rejects.toThrow();
  });
});
