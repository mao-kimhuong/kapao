import { secretMatches } from "@/server/telegram/webhook";
import { runAllRecurring } from "@/server/services/recurring";
import { cleanupRateLimits } from "@/server/services/rate-limit";
import { purgeDeletedRecords } from "@/server/services/retention";

// Vercel Cron, once a day within 17:00 UTC (just after midnight in Phnom Penh), see vercel.json.
// Also removes records deleted more than 30 days ago (the privacy policy promises this).
// The app also catches up when the user opens it, so a late run only delays records.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "not_configured" }, { status: 503 });
  if (!secretMatches(request.headers.get("authorization")?.replace(/^Bearer /, ""), secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const created = await runAllRecurring();
  // Daily housekeeping: deleted records older than 30 days, old rate-limit windows
  const purged = await purgeDeletedRecords();
  await cleanupRateLimits();
  return Response.json({ created, purged });
}
