# Decisions

## 2026-12-31 Stage 1

- **TypeScript 6.0.3, not 7.1.2.** `typescript-eslint` (used by `eslint-config-next` 16.5.3) refuses to run with TS 7 and supports `<6.1.0`. Step back to TS 7 when typescript-eslint supports it.
- **Cache Components off.** `create-next-app` turned on `cacheComponents` and `partialPrefetching`. Every Kapao page shows one user's private data, so there is nothing to put in a shared static shell, and the mode forces a `<Suspense>` boundary around every session read. Pages render per request.
- **`user_id` is `uuid` with a foreign key to `neon_auth.user(id) ON DELETE CASCADE`.** The docs do not say, so I checked the dev database: `neon_auth.user.id` is `uuid`. When an admin removes a login, its Kapao data goes with it. Tests create a stand-in `neon_auth.user` table in PGlite.
- **Auth is created lazily** (`getAuth()`). `createNeonAuth` throws when the cookie secret is missing, which would break `next build` without keys.
- **Database driver: `drizzle-orm/neon-http`.** It needs no WebSocket (local Node 20 has none). Services do not rely on interactive transactions: first-login setup and account deletion are written so running them again is safe.
- **Tests use PGlite** (real Postgres in WASM) with the same migrations, so isolation and report SQL are tested without a Neon account.
- **Soft delete for records** (`deleted_at` on transactions and transfers) so "delete with undo" can restore the exact row. Reports and balances skip deleted rows. Account deletion removes them for real.
- **System categories are shared and fixed.** Users add, rename and archive their own categories; they cannot archive the system ones.
- **No recharts in stage 1.** The day and month bars in the approved design are simple bars, drawn with CSS. Add recharts when a chart needs it.
- **Hand-written service worker instead of `@serwist/next`.** Its only job is to show `offline.html` when a page cannot load. It caches nothing else, so no private data is ever stored. Serwist also needs webpack, and this app builds with Turbopack.
- **Default language Khmer.** The first visit uses the browser language when it is English, otherwise Khmer.
- **Account deletion removes all Kapao data.** Neon Auth does not support self-service user deletion (the API returns 404). The login itself must be removed by the project admin with the Neon API or CLI until Neon supports it.
- **Dev logging of Server Function arguments is off** (`logging.serverFunctions: false`). Next 16 prints action arguments in the dev terminal, which would log amounts and notes.
- **History search sits in the address (`?q=`).** That keeps links and the back button working, but hosting logs may record the search words. Move search to a POST if that becomes a concern.
- **`npm run db:migrate` loads `.env.local`** in `drizzle.config.ts`. Migrations were run on the dev branch on 2026-12-31 with the user's OK.

## 2026-12-31 Stage 2

- **grammY's `Api` client, our own update handler.** The webhook route reads the update itself and calls `handleUpdate(api, update)`. No `Bot` instance, so there is no `getMe` call on every cold start, and tests pass a fake API.
- **Repeat protection in two layers.** `telegram_updates` keeps each update id (rows older than 7 days are removed by the daily job). Records from Telegram also get `client_id = telegram:<update_id>`, so even a retry after a failure saves once. When handling fails, the update id is forgotten and the route returns 500, so Telegram retries.
- **`telegram_drafts` table** (not in the plan) holds a record while the bot asks "riel or dollars?". A draft is taken once and expires after 1 hour.
- **Telegram records go to the first active wallet.** Picking a wallet in chat can come later.
- **Keywords for categories** (`fuel` is Transport, `coffee` is Food, and more in `src/lib/telegram/parse.ts`). An exact category name keeps no note; a keyword keeps the word as the note; an unknown word goes to Other with the word as the note, as the plan says.
- **The bot has its own language** (`telegram_links.locale`), copied from Settings when connecting and changed with /language.
- **One Telegram account per Kapao account.** Connecting a Telegram account that was linked elsewhere moves it.
- **The daily summary is claimed per local day** (`last_summary_date`), so a second run on the same day sends nothing.
- **Callback data uses 22-character ids** (uuid as base64url) to fit Telegram's 64-byte limit. Every lookup still filters by the linked user's id.

## 2026-12-31 Stage 3

- **Budgets have one currency each** (the main currency by default). Spending is converted into it in SQL with each record's own rate. Warnings: 80% ("near") and 100% ("over"), shown on Home, the Budgets page and in Telegram replies. No push notifications.
- **Recurring dates count from the start date** (`occurrence(start, frequency, n)`), so a rule on the 31st goes 31 Jan, 28 Feb, 31 Mar and never drifts. Each made record has `client_id = recurring:<rule>:<n>`, and the rule only moves forward from the index it read, so two runs at once still make each record once.
- **Recurring runs twice a day in practice:** a cron at 17:05 UTC (just after midnight in Phnom Penh) and a catch-up when the user opens the app. Records made late use the rate from Settings at that moment, like any new record.
- **A rule whose wallet or category was archived pauses itself** instead of failing every day.
- **Goal deposits are notes, not wallet movements.** Keeping savings in a wallet is what wallets and transfers are for; a goal only tracks progress. Withdrawals cannot go below zero.
- **Debts always move money through a wallet**: lending takes it out, borrowing brings it in, payments move it back. Wallet balance SQL includes debts and payments; reports do not. A payment cannot be more than what is left, and the amount cannot drop below what was paid.
- **Wallets and categories used by rules, debts or payments are archived, not deleted**, like those used by records.
- **Excel: write-excel-file instead of exceljs.** exceljs 4.4.0 (last release 2024) pulls in `unzipper` (Zip Slip, high) and an old `uuid` (moderate). write-excel-file only writes files and has no open advisories. Money becomes a number only in the sheet cell, rounded for display.
- **Formula injection:** text in CSV and Excel that starts with `= + - @`, tab or carriage return gets a leading apostrophe (`guardFormula`). Excel cells are always string cells, never formulas.
- **PDF: pdfkit with Noto Sans Khmer + Noto Sans, embedded.** Kantumruy Pro is only published as a variable font, which pdfkit does not embed reliably. Noto Sans Khmer has no Latin letters or digits, so each line is split into Khmer and Latin runs, each drawn with its own font. Khmer shaping (subscripts, pre-base vowels) was checked by rendering the PDF to an image.

## 2026-12-31 Stage 4

- **Provider: Claude for text, receipts and summaries; OpenAI speech-to-text for voice notes** (user's choice). Claude does not take audio.
- **Official SDKs (`@anthropic-ai/sdk`, `openai`) instead of the Vercel `ai` package** listed in CLAUDE.md. The first-party Anthropic SDK has typed structured outputs (`messages.parse` + zod), refusal fallbacks and current request options; the `ai` wrapper would add a layer between us and those. Recorded here as a step away from the listed stack.
- **Model `claude-opus-5-5` by default, effort `low`**, set by `AI_MODEL`. Reading one record is a small task; low effort keeps cost and wait down. Switching to Sonnet or Haiku is a one-line setting if cost matters more.
- **Server-side refusal fallback** (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`) on every Claude call, and `stop_reason: "refusal"` is handled before reading output.
- **The model's answer is input, not truth.** `validateDraft` re-parses the amount per currency, maps the category key to this user's own or system categories only (else Other), and keeps a date only within the last year up to tomorrow. The draft opens on the normal Add screen (or Save / Cancel in Telegram); nothing is saved until the user confirms.
- **Summary numbers come from SQL, enforced in code.** The model gets formatted facts from the reports and must copy numbers exactly. Every number in its text must appear in the facts, or the app shows a plain template summary instead. A summary is stored with a hash of its facts and reused until the records change, so viewing it twice costs one use.
- **Limit: 30 uses per user per local month** (`ai_usage`, kind and token counts only, no content). The use is counted before the call and given back if the provider fails. Two requests at the exact same moment could both pass the last free use; accepted.
- **Consent is stored** (`user_settings.ai_consent_at`) and can be withdrawn. Photos and audio are read in memory and never written to disk, the database or logs.
- **Upload size 4 MB** (Vercel allows 4.5 MB per request). Photos are shrunk in the browser to 1568 px JPEG first; voice recording stops after one minute.
- **Telegram:** photos, voice notes, and sentences the simple parser cannot read become AI drafts with Save / Cancel. Records the simple parser can read never go to the AI. `/summary` gives the month summary.

## 2026-12-31 Stage 5

- **A shared wallet stays in its owner's books.** Records keep `user_id = owner`; `created_by` names the member who wrote one. Every per-user service, report and test from stages 1-4 is unchanged and still strictly per user: a member reaches the wallet only through `src/server/services/sharing.ts`.
- **One permission check, `walletAccess()` / `requireWalletAccess(actor, wallet, need)`.** Roles: owner (everything), editor = "can add" (sees the wallet, adds records, changes or deletes only their own), viewer = "view only". No access gives `not_found`, so a wallet's existence never leaks; access without the right role gives `not_allowed`. Adding needs an active (not archived) wallet. The check and its tests were written before any screen.
- **Records in a shared wallet use the owner's categories and the owner's rate**, and count in the owner's reports, not the member's. A member cannot move a record to another of the owner's wallets.
- **Invitations:** random token, only its hash stored, single use (claimed in one statement), expire after 7 days, cancellable by the owner. Every failure reads the same ("not valid") so links cannot be probed. At most 10 members per wallet.
- **Leaving / deleting:** a member who leaves loses access; their records stay with the owner. Deleting a member's account clears `created_by` on their records in others' books. Deleting the owner's account removes the wallet, its records and memberships.
- **Out of scope for now:** transfers and recurring rules stay owner-only; Telegram writes only to your own wallets; no undo for deleting a shared record; after signing in from an invitation link the person opens the link again (the auth middleware does not carry a return address).
- **Not-found pages under a loading screen return HTTP 200** (Next streams the loading state before `notFound()`); the page shows "Page not found" and no data.

## 2026-12-31 Before launch

- **Error tracking: Vercel logs only** (user's choice). One scrubbed JSON line per error (`"app":"kapao"`), from `onRequestError`, every caught server error and browser error screens. The scrubber removes emails, numbers, quoted values, bracketed row data, Khmer text, tokens and query strings; paths have ids replaced by `:id`.
- **Rate limits in Postgres** (`rate_limits`, fixed windows, one upsert per hit) instead of a new service. Keys are salted hashes. Neon Auth also has its own sign-in limit (about 5 tries per IP, seen in testing), which trips before ours; ours adds per-email and email-sending limits and covers writes and the bot.
- **CSP with a per-request nonce** passed to Next.js through the request-header override that next-intl also uses; `style-src-attr 'unsafe-inline'` is allowed because progress bars and chart heights are style attributes.
- **Account deletion deletes the login with the Neon API** (`DELETE /projects/{project}/branches/{branch}/auth/users/{id}`, beta). The user is signed out first, which ends the session.
- **Backups:** Neon point-in-time restore is the main path; a logical export (`src/server/backup.ts`) is tested in CI with every table filled. Docker was not needed.
- **Legal texts are drafts** with operator placeholders in `src/lib/legal.ts` and a visible DRAFT banner until reviewed.

## 2026-12-31 Correction

- **The database in `.env.local` was the Neon branch named "production" (the default branch), not a dev branch.** The production check found it through the Neon API. So the migrations, test accounts and backup test described above as "on dev" ran on that branch. Test accounts' Kapao data was deleted; their logins (kapao-test-…@example.com) remain. Fix: create a real `dev` branch for `.env.local` and keep "production" for Vercel only.
