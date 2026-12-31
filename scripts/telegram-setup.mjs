// After deploying: points the bot at the app's webhook and sets its command menu.
// Run: node --env-file=.env.local scripts/telegram-setup.mjs https://your-app.vercel.app
// The secret goes to Telegram, which then sends it in every webhook call.

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const base = process.argv[2];
if (!token || !secret) throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET");
if (!base?.startsWith("https://")) throw new Error("Pass the app's https URL, e.g. https://kapao.vercel.app");

const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => r.json());

const webhook = await api("setWebhook", {
  url: `${base.replace(/\/$/, "")}/api/telegram/webhook`,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
});
console.log("setWebhook:", webhook.ok ? "ok" : webhook.description);

const commands = {
  en: [
    ["today", "Today's totals"], ["month", "This month"], ["year", "This year"],
    ["undo", "Remove the last record"], ["language", "ភាសាខ្មែរ"], ["help", "How to write a record"],
  ],
  km: [
    ["today", "សរុបថ្ងៃនេះ"], ["month", "ខែនេះ"], ["year", "ឆ្នាំនេះ"],
    ["undo", "លុបកំណត់ត្រាចុងក្រោយ"], ["language", "English"], ["help", "របៀបកត់ត្រា"],
  ],
};
for (const [lang, list] of Object.entries(commands)) {
  const body = { commands: list.map(([command, description]) => ({ command, description })) };
  const res = await api("setMyCommands", lang === "en" ? body : { ...body, language_code: lang });
  console.log(`setMyCommands ${lang}:`, res.ok ? "ok" : res.description);
}
