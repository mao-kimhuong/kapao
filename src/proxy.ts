import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { authConfigured, getAuth } from "./server/auth";

const handleI18n = createMiddleware(routing);

// Pages anyone can open. Everything else needs a session. Pages and
// services check the session again; this only sends people to sign in early.
const PUBLIC = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/verify-email"];

export default async function proxy(request: NextRequest) {
  const response = handleI18n(request);
  if (response.headers.has("location") || !authConfigured()) return response;

  const [, locale, ...rest] = request.nextUrl.pathname.split("/");
  const path = `/${rest.join("/")}`;
  if (PUBLIC.some((p) => path === p || path.startsWith(`${p}/`))) return response;

  const authResponse = await getAuth().middleware({ loginUrl: `/${locale}/sign-in` })(request);
  if (authResponse.headers.has("location")) return authResponse;
  // Keep refreshed session cookies
  for (const cookie of authResponse.headers.getSetCookie()) response.headers.append("set-cookie", cookie);
  return response;
}

export const config = {
  matcher: "/((?!api|icons|_next|_vercel|.*\\..*).*)",
};
