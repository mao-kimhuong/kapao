import createMiddleware from "next-intl/middleware";
import type { NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy } from "./lib/security";
import { routing } from "./i18n/routing";
import { authConfigured, getAuth } from "./server/auth";

const handleI18n = createMiddleware(routing);

// Pages anyone can open. Everything else needs a session. Pages and
// services check the session again; this only sends people to sign in early.
const PUBLIC = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/verify-email", "/privacy", "/terms"];

/**
 * Adds the CSP to the response, and passes it (with its nonce) to Next.js
 * through the request headers, merged with any headers next-intl forwards.
 */
function withCsp(request: NextRequest, response: NextResponse): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const forwarded = new Headers();
  const listed = response.headers.get("x-middleware-override-headers");
  if (listed) {
    for (const key of listed.split(",")) {
      const value = response.headers.get(`x-middleware-request-${key}`);
      if (value !== null) forwarded.set(key, value);
    }
  } else {
    request.headers.forEach((value, key) => forwarded.set(key, value));
  }
  forwarded.set("x-nonce", nonce);
  forwarded.set("content-security-policy", csp);
  forwarded.forEach((value, key) => response.headers.set(`x-middleware-request-${key}`, value));
  response.headers.set("x-middleware-override-headers", [...forwarded.keys()].join(","));
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export default async function proxy(request: NextRequest) {
  return withCsp(request, await route(request));
}

async function route(request: NextRequest): Promise<NextResponse> {
  const response = handleI18n(request);
  if (response.headers.has("location") || !authConfigured()) return response;

  const [, locale, ...rest] = request.nextUrl.pathname.split("/");
  const path = `/${rest.join("/")}`;
  if (PUBLIC.some((p) => path === p || path.startsWith(`${p}/`))) return response;

  const authResponse = await getAuth().middleware({ loginUrl: `/${locale}/sign-in` })(request);
  if (authResponse.headers.has("location")) return authResponse as NextResponse;
  // Keep refreshed session cookies
  for (const cookie of authResponse.headers.getSetCookie()) response.headers.append("set-cookie", cookie);
  return response;
}

export const config = {
  matcher: "/((?!api|icons|_next|_vercel|.*\\..*).*)",
};
