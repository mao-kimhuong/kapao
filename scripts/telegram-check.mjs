// Finds why the Telegram bot does not answer in production. Prints no secrets.
//
//   npx vercel@latest env pull .env.production.check --environment=production
//   node scripts/telegram-check.mjs .env.production.check
//   rm .env.production.check
//
// Checks the bot token and username, the webhook Telegram has, Telegram's last
// delivery error, and whether the live site accepts an empty test update signed
// with the production secret (which also shows the deployment has the new settings).

import { existsSync, readFileSync } from "node:fs";

const file = process.argv[2];
if (!file || !existsSync(file)) {
  console.error("Usage: node scripts/telegram-check.mjs <production env file>");
  process.exit(2);
}
const env = Object.fromEntries(
  readFileSync(file, "utf8")
    .split("\n")
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1")]),
);

let failed = 0;
const report = (ok, text) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
};

const token = env.TELEGRAM_BOT_TOKEN;
const app = (env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
const expectedHook = `${app}/api/telegram/webhook`;
for (const name of ["TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME", "TELEGRAM_WEBHOOK_SECRET", "NEXT_PUBLIC_APP_URL"]) {
  report(Boolean(env[name]), `${name} is set in production`);
}
if (!token || !app) process.exit(1);

const tg = async (method) => (await fetch(`https://api.telegram.org/bot${token}/${method}`)).json();

// 1. Token and username
const me = await tg("getMe");
report(me.ok, me.ok ? `bot token works: @${me.result.username}` : `bot token refused by Telegram (${me.error_code})`);
if (me.ok) {
  const configured = (env.TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "");
  report(
    configured === me.result.username,
    configured === me.result.username
      ? "TELEGRAM_BOT_USERNAME matches the token's bot (Connect opens the right bot)"
      : `TELEGRAM_BOT_USERNAME is "${configured}" but the token belongs to @${me.result.username}: Connect opens the wrong bot`,
  );
}

// 2. What Telegram has
const info = (await tg("getWebhookInfo")).result ?? {};
report(Boolean(info.url), info.url ? `webhook is set: ${info.url}` : "no webhook set: run scripts/telegram-setup.mjs (see below)");
if (info.url) report(info.url === expectedHook, `webhook points at this site (${expectedHook})`);
const recentError = info.last_error_date && Date.now() / 1000 - info.last_error_date < 24 * 3600;
report(!recentError, recentError ? `Telegram's last delivery error: "${info.last_error_message}" at ${new Date(info.last_error_date * 1000).toISOString()}` : "no delivery error in the last 24 hours");
console.log(`info messages waiting at Telegram: ${info.pending_update_count ?? 0}`);

// 3. The live site accepts a signed, empty update (does nothing, saves nothing)
const r = await fetch(expectedHook, {
  method: "POST",
  headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": env.TELEGRAM_WEBHOOK_SECRET ?? "" },
  body: JSON.stringify({ update_id: 2_000_000_000 + Math.floor(Math.random() * 100_000_000) }),
});
const meaning =
  r.status === 200 ? "the site accepts updates with the production secret"
  : r.status === 401 ? "the site has a DIFFERENT webhook secret than Vercel's settings: Redeploy so the deployment uses the current settings"
  : r.status === 503 ? "the site says Telegram is not configured: TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME or TELEGRAM_WEBHOOK_SECRET is missing in the deployment (add them, then Redeploy)"
  : r.status >= 500 ? "server error: Vercel > Logs, search \"app\":\"kapao\""
  : "unexpected answer";
report(r.status === 200, `live webhook test: HTTP ${r.status} - ${meaning}`);

if (failed > 0) {
  console.log(`\n${failed} problem(s). If the webhook is missing or wrong, register it with production's values:`);
  console.log(`  node --env-file=${file} scripts/telegram-setup.mjs ${app}`);
  console.log("then run this check again. Remember to Redeploy after changing Vercel settings.");
} else {
  console.log("\nTelegram is wired up. In the app: Settings > Connect Telegram > Open Telegram > tap Start within 10 minutes.");
}
process.exit(failed > 0 ? 1 : 0);
