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
