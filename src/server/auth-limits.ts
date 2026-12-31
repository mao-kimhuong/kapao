import { clientIp, hit, LIMITS } from "./services/rate-limit";

const EMAIL_SENDS = ["request-password-reset", "send-verification-email", "email-otp/send-verification-otp", "forget-password"];
const LIMITED = ["sign-in/email", "sign-up/email", "reset-password", "email-otp/verify-email", ...EMAIL_SENDS];

function tooMany(retryAfter: number): Response {
  return Response.json(
    { code: "RATE_LIMITED", message: "Too many tries. Please wait and try again." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

/**
 * Limits sign in, sign up and password/verification emails before they reach
 * Neon Auth: per IP, plus per email address for sign in and emails. Returns a
 * 429 response, or null to go on.
 */
export async function authRateLimit(request: Request, path: string[]): Promise<Response | null> {
  if (request.method !== "POST") return null;
  const route = path.join("/");
  if (!LIMITED.includes(route)) return null;

  const ip = await hit(LIMITS.authIp, clientIp(request));
  if (!ip.ok) return tooMany(ip.retryAfter);

  let email = "";
  try {
    const body = (await request.clone().json()) as { email?: unknown };
    email = typeof body.email === "string" ? body.email.trim() : "";
  } catch {
    // Not JSON: Neon Auth will refuse it
  }
  if (email && route === "sign-in/email") {
    const r = await hit(LIMITS.signInEmail, email);
    if (!r.ok) return tooMany(r.retryAfter);
  }
  if (email && EMAIL_SENDS.includes(route)) {
    const r = await hit(LIMITS.emailSend, email);
    if (!r.ok) return tooMany(r.retryAfter);
  }
  return null;
}
