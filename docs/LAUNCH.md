# Before public launch

Status of the "Before public launch" list in PLAN.md. ✅ done in code · 👤 you must do it.

| Item | Status | Where / what to do |
|---|---|---|
| Email verification on | 👤 | Neon Console → production branch → Auth → Configuration → turn on **Verify at sign-up** (email code). The app already has the verify screen (`/verify-email`) and handles "email not verified" on sign in. Codes need Neon's email sending, or your own email provider for links. Test: sign up with a real address, enter the code. |
| Rate limits on login and writes | ✅ | `src/server/services/rate-limit.ts`, `src/server/auth-limits.ts`. Sign in: 30 tries per IP and 8 per email per 15 min. Reset and verification emails: 4 per address per hour. App writes: 120 per user per 10 min. Telegram: 60 messages per account per 10 min. AI: 30 uses per user per month. IPs and emails are stored only hashed. |
| Security headers | ✅ | `src/lib/security.ts`, `src/proxy.ts`. Strict CSP with a fresh nonce per request (no inline scripts), HSTS (2 years, preload), `nosniff`, no framing, strict referrer policy, camera/microphone allowed only on this site. Check after deploy: securityheaders.com and the browser console (no CSP errors). |
| Privacy policy and terms | ✅ drafts, 👤 review | `/privacy`, `/terms` in Khmer and English. They say Telegram messages pass through Telegram, and name Neon, Vercel, Google, Anthropic and OpenAI. 👤 Fill in `src/lib/legal.ts` (operator name, contact email). They are **drafts**: have a qualified person review both languages, then set `draft: false` there to remove the banner. |
| Account deletion removes everything | ✅ code, 👤 keys | Settings → Delete account deletes all Kapao data, signs out, and deletes the Neon Auth login through the Neon API. 👤 Add `NEON_API_KEY` (a project-scoped key is enough), `NEON_PROJECT_ID` and `NEON_BRANCH_ID` (production branch) in Vercel. Without them the data is deleted and the login must be removed by hand (Neon Console → Auth → Users). Test once with a throwaway account. |
| Tested backup restore | ✅ logical, 👤 Neon | `docs/BACKUP.md`. The export and restore is tested on every `npm run check` and was run against the dev branch. 👤 Do one Neon point-in-time restore test of production before launch and log it in BACKUP.md. |
| Error tracking without personal data | ✅ | Vercel logs: every server error (`src/instrumentation.ts`), every caught error, and browser errors (`/api/client-error`) are one JSON line with `"app":"kapao"`, scrubbed of emails, numbers, quoted values, row data, Khmer text, tokens and query strings. 👤 In Vercel → Logs, filter `level:error`; set a log drain or alert if you want notifications. Note: Vercel keeps logs for a limited time on the free plan. |
| Own Google keys, consent screen published | 👤 | Google Cloud Console → APIs & Services → OAuth consent screen: app name Kapao, support email, privacy policy URL `https://<your domain>/en/privacy`, terms URL `/en/terms`, scopes email and profile only → **Publish app**. Credentials → OAuth client (Web application) → redirect URI `{NEON_AUTH_BASE_URL}/callback/google`. Put the client id and secret in Neon Console → Auth → Google, and add your domain to Neon Auth's trusted domains. |

## Also before launch

- **Check production settings** without printing secrets: `npx vercel@latest env pull .env.production.check --environment=production`, then `node scripts/check-production-env.mjs .env.production.check`, then delete the file. It confirms production is the Neon default branch (not dev), sign-in and data share that branch, `NEON_BRANCH_ID` matches it, Google uses your own keys (`standard`, not `shared`), and no secret is copied from dev.

- Run every migration on production: `DATABASE_URL=<production> npm run db:migrate` (ask before doing it; dev has 0000–0009).
- Set all environment variables in Vercel (see `.env.example`), with **different** secrets from dev.
- Use a separate Telegram bot for production and run `scripts/telegram-setup.mjs` with the production URL.
- `CRON_SECRET` set, and check both daily jobs ran (Vercel → Cron Jobs).
- Vercel's free plan is for non-commercial use: move to Pro before charging money or showing ads (PLAN.md).
- Look at every page at 390 px and 1280 px in both languages.
