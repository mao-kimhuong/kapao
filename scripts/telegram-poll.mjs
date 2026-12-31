// Local testing without a public URL: asks Telegram for new updates and
// posts each one to the local webhook, with the secret header.
// Run: node --env-file=.env.local scripts/telegram-poll.mjs  (with `npm run dev` running)
// Only works while no webhook is set for the bot. Never prints message text.

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const local = process.env.LOCAL_WEBHOOK_URL ?? "http://localhost:3000/api/telegram/webhook";
if (!token || !secret) throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in .env.local");

const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  }).then((r) => r.json());

const info = await api("getWebhookInfo");
if (info.result?.url) {
  console.error("A webhook is set for this bot, so polling cannot work. Remove it first or test on the deployed app.");
  process.exit(1);
}

let offset = 0;
console.log("Polling Telegram. Send messages to the bot; press Ctrl+C to stop.");
for (;;) {
  const res = await api("getUpdates", { offset, timeout: 30, allowed_updates: ["message", "callback_query"] });
  if (!res.ok) {
    console.error("getUpdates failed:", res.error_code);
    await new Promise((r) => setTimeout(r, 3000));
    continue;
  }
  for (const update of res.result) {
    offset = update.update_id + 1;
    const r = await fetch(local, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify(update),
    });
    const kind = update.message ? "message" : update.callback_query ? "button" : "other";
    console.log(`update ${update.update_id} (${kind}) -> ${r.status}`);
  }
}
