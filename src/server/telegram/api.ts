import { Api } from "grammy";
import type { BotApi } from "./bot";

let api: Api | undefined;

/** grammY's Telegram API client. Created on first use so builds work without the token. */
export function telegramApi(): BotApi {
  if (!api) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
    api = new Api(token);
  }
  return api;
}

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME && process.env.TELEGRAM_WEBHOOK_SECRET);
}
