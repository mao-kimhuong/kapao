import { scrub, scrubStack } from "@/lib/scrub";

export type ErrorContext = { where: string; path?: string; method?: string; digest?: string };

/**
 * Writes one error as a JSON line to the server log (Vercel logs), with no
 * personal data: the text is scrubbed, the path has no query string, and no
 * user id, amount, note or message text is included.
 */
export function reportError(error: unknown, context: ErrorContext): void {
  const err = error instanceof Error ? error : new Error(typeof error === "string" ? error : "unknown");
  const code = typeof (error as { code?: unknown })?.code === "string" ? (error as { code: string }).code : undefined;
  const digest =
    context.digest ?? (typeof (error as { digest?: unknown })?.digest === "string" ? (error as { digest: string }).digest : undefined);
  const line = {
    level: "error",
    app: "kapao",
    time: new Date().toISOString(),
    where: context.where,
    method: context.method,
    path: context.path ? scrub(context.path.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id"), 200) : undefined,
    name: err.name,
    code: code ? scrub(code, 40) : undefined,
    message: scrub(err.message),
    digest,
    stack: scrubStack(err.stack),
  };
  console.error(JSON.stringify(line));
}
