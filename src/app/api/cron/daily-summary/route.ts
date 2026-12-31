import { telegramApi, telegramConfigured } from "@/server/telegram/api";
import { handleCronRequest } from "@/server/telegram/webhook";

// Vercel Cron calls this once a day within 13:00 UTC (20:00 in Phnom Penh), see vercel.json.
export async function GET(request: Request) {
  if (!telegramConfigured()) return Response.json({ error: "not_configured" }, { status: 503 });
  return handleCronRequest(request, { secret: process.env.CRON_SECRET, api: telegramApi() });
}
