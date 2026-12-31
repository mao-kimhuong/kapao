import { telegramApi, telegramConfigured } from "@/server/telegram/api";
import { handleWebhookRequest } from "@/server/telegram/webhook";

export async function POST(request: Request) {
  if (!telegramConfigured()) return Response.json({ error: "not_configured" }, { status: 503 });
  return handleWebhookRequest(request, { secret: process.env.TELEGRAM_WEBHOOK_SECRET, api: telegramApi() });
}
