import { idSchema } from "./services/errors";

/** Needs a Neon API key (project-scoped is enough) and the project and branch ids. */
export function neonAdminConfigured(): boolean {
  return Boolean(process.env.NEON_API_KEY && process.env.NEON_PROJECT_ID && process.env.NEON_BRANCH_ID);
}

/**
 * Deletes a login from Neon Auth with the Neon API (beta endpoint
 * deleteBranchNeonAuthUser). Neon Auth does not let users delete themselves,
 * so the server does it. A login that is already gone counts as deleted.
 */
export async function deleteAuthUser(
  userId: string,
  fetchFn: typeof fetch = fetch,
): Promise<"deleted" | "not_configured"> {
  if (!idSchema.safeParse(userId).success) throw new Error("bad user id");
  if (!neonAdminConfigured()) return "not_configured";
  const url = `https://console.neon.tech/api/v2/projects/${encodeURIComponent(process.env.NEON_PROJECT_ID!)}/branches/${encodeURIComponent(process.env.NEON_BRANCH_ID!)}/auth/users/${userId}`;
  const response = await fetchFn(url, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${process.env.NEON_API_KEY}`, Accept: "application/json" },
  });
  if (response.ok || response.status === 404) return "deleted";
  throw Object.assign(new Error("neon_auth_delete_failed"), { code: `http_${response.status}` });
}
