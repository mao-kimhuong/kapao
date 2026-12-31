# Accounts to set up

Put values in `.env.local` yourself. Never paste them into a chat.

1. **Neon**: create a project and a `dev` branch. Turn on Auth for the branch. Copy the pooled connection string and the Auth URL.
2. **Cookie secret**: run `openssl rand -base64 32`.
3. **Google**: on the dev branch you can test with Neon's shared keys. Before launch, create your own OAuth client in Google Cloud (type: Web application). Redirect URI: `{NEON_AUTH_BASE_URL}/callback/google`. Add the keys in the Neon Console, add your domain to trusted domains, and publish the consent screen.
4. **Vercel**: import the Git repository and add the same variables. Preview should use the dev branch, Production the main branch.
5. **Telegram (stage 2)**: create the bot with @BotFather. Put the token in `TELEGRAM_BOT_TOKEN` and the username (without @) in `TELEGRAM_BOT_USERNAME`. For `TELEGRAM_WEBHOOK_SECRET` and `CRON_SECRET`, run `openssl rand -hex 32` once for each (letters and digits only, which Telegram requires).
   - **Local test:** run `npm run dev`, then `node --env-file=.env.local scripts/telegram-poll.mjs` in a second terminal, and message the bot. This only works while no webhook is set.
   - **After deploying:** add the four values in Vercel, then run `node --env-file=.env.local scripts/telegram-setup.mjs https://your-app.vercel.app`. That sets the webhook and the command menu. Vercel runs the daily summary from `vercel.json` and sends `CRON_SECRET` itself.
   - Use a separate bot for production, so local polling never takes messages meant for the live app.
6. **AI (stage 4)**: create an API key at console.anthropic.com (`ANTHROPIC_API_KEY`) and, for voice notes, one at platform.openai.com (`OPENAI_API_KEY`). Set a monthly spend limit in both consoles. Set `AI_ENABLED=true` to turn the AI helper on; `false` turns it off everywhere at once (the global switch). `AI_MONTHLY_LIMIT` is uses per user per month (default 30). `AI_MODEL` picks the Claude model (default `claude-opus-5-5`; `claude-sonnet-5-5` or `claude-haiku-4-5` cost less). Add the same values in Vercel.
7. **Before launch**: see `docs/LAUNCH.md` for the full checklist (email verification, Google keys, legal review, Neon API key for account deletion, backup restore test).
