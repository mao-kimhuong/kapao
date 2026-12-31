import { reportError } from "@/server/report-error";
import { clientIp, hit, LIMITS } from "@/server/services/rate-limit";

/** Errors from the browser's error screen. Scrubbed like server errors; rate limited per IP. */
export async function POST(request: Request) {
  if (!(await hit(LIMITS.clientErrors, clientIp(request))).ok) return new Response(null, { status: 204 });
  let body: { name?: unknown; message?: unknown; digest?: unknown; path?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 204 });
  }
  const error = new Error(typeof body.message === "string" ? body.message.slice(0, 500) : "client error");
  error.name = typeof body.name === "string" ? body.name.slice(0, 60) : "Error";
  error.stack = undefined;
  reportError(error, {
    where: "client",
    path: typeof body.path === "string" ? body.path.slice(0, 200) : undefined,
    digest: typeof body.digest === "string" ? body.digest.slice(0, 40) : undefined,
  });
  return new Response(null, { status: 204 });
}
