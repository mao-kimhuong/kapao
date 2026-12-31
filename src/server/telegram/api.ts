import { Api } from "grammy";
import type { BotApi } from "./bot";

let api: BotApi | undefined;

/**
 * grammY's Telegram API client, plus file download for photos and voice
 * notes. Created on first use so builds work without the token.
 */
export function telegramApi(): BotApi {
  if (!api) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
    const grammy = new Api(token);
    api = {
      sendMessage: (chatId, text, other) => grammy.sendMessage(chatId, text, other),
      editMessageText: (chatId, messageId, text, other) => grammy.editMessageText(chatId, messageId, text, other),
      answerCallbackQuery: (id, other) => grammy.answerCallbackQuery(id, other),
      async downloadFile(fileId) {
        const file = await grammy.getFile(fileId);
        if (!file.file_path) throw new Error("telegram_file_missing");
        // The file URL contains the bot token: it is never logged
        const response = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
        if (!response.ok) throw new Error("telegram_file_download");
        return new Uint8Array(await response.arrayBuffer());
      },
    };
  }
  return api;
}

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME && process.env.TELEGRAM_WEBHOOK_SECRET);
}
