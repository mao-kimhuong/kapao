import { createNeonAuth, type NeonAuth } from "@neon/auth/next/server";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { idSchema } from "./services/errors";

let instance: NeonAuth | undefined;

export function authConfigured(): boolean {
  return Boolean(process.env.NEON_AUTH_BASE_URL) && (process.env.NEON_AUTH_COOKIE_SECRET?.length ?? 0) >= 32;
}

/** Created on first use: createNeonAuth throws without its keys, which would break builds. */
export function getAuth(): NeonAuth {
  if (!instance) {
    if (!authConfigured()) throw new Error("Neon Auth is not configured");
    instance = createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL!,
      cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
      logLevel: "error",
    });
  }
  return instance;
}

export type SessionUser = { id: string; email: string; name: string; emailVerified: boolean };

/** The signed-in user from the server session, or null. Never from the request body. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (!authConfigured()) return null;
  const { data } = await getAuth().getSession();
  const user = data?.user;
  if (!user || !idSchema.safeParse(user.id).success) return null;
  return { id: user.id, email: user.email, name: user.name, emailVerified: Boolean(user.emailVerified) };
}

/** The signed-in user, or a redirect to the sign-in page. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    const locale = await getLocale();
    return redirect({ href: "/sign-in", locale });
  }
  return user;
}
