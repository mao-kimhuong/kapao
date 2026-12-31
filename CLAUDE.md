# Kapao (កាបូប)

Public money-notes app for Cambodia: write down income and spending in seconds, see day, month and year reports. Khmer and English, USD and KHR.

Read before writing code:
- `docs/PLAN.md`: features, data model, stages and "done when" lists
- `docs/DESIGN.md`: colours, type, components, Khmer wording
- `docs/design/*.dc.html`: approved look of Home (Main), Add record and Month report. Reference only: copy the look and wording, not the code.

## Stack
One Next.js app (App Router, TypeScript strict) on Vercel, Neon Postgres. No FastAPI, Docker, Traefik or microservices.

Versions checked on npm on 2026-12-31: next 16.5.3, react 19.3.1, typescript 7.1.2, tailwindcss 4.3.5, drizzle-orm 0.45.4 (do not use the 1.0 release candidate), @neondatabase/serverless 1.2.2, @neon/auth 0.10.1, next-intl 4.17.5, recharts 3.11.3, zod 4.6.7, grammy 1.48.1, @serwist/next 9.6.0, ai 7.1.23.
They have not been tested together. If two conflict, step the smaller dependency back to the newest version that works and note it in `docs/DECISIONS.md`. Pin exact versions. Install a package only in the stage that needs it.

For Next.js 16, @neon/auth and next-intl, read the current official docs instead of relying on memory. Next.js 16 uses `proxy.ts`, not `middleware.ts`.

## Structure
- `src/app/[locale]/...` pages, `src/app/api/...` routes
- `src/server/` database, auth and services. All reads and writes go through services here. Pages, API routes and the Telegram bot call the same services.
- `src/lib/money.ts` all money parsing, rounding and formatting
- `src/messages/en.json`, `km.json` every visible word
- `drizzle/` generated migrations

## Rules that must never break
1. **User isolation.** Take the user id from the server session, never from the request. Every service function takes `userId` and filters by it. Check that related ids (wallet, category) belong to that user or are system defaults.
2. **Money.** `numeric` in Postgres, decimal strings in TypeScript. Never use floating point for stored or summed money. USD has 2 decimals; KHR is a whole number. Round only for display.
3. **Rates.** Save the exchange rate on every record. Changing the rate in Settings never changes old records.
4. **Dates.** `date` is the user's local calendar day (default Asia/Phnom_Penh). Never derive it from the UTC day.
5. **Reports are calculated in SQL** from records. No stored totals.
6. **Validate** all input with zod on the server.
7. **Secrets** stay in `.env.local` and Vercel settings. Never print, log or commit them, and never ask for them in chat. Never log amounts, notes or message text.
8. **Two languages.** No hardcoded UI text. Add en and km together. Digits are always Latin.
9. **Database safety.** Develop on a Neon `dev` branch. Never run migrations on production, reset a database or delete data without asking first.

## Way of working
- Build one stage at a time with `/stage <number>`. Do not start the next stage without the user's go-ahead.
- Small commits. Never push or deploy without asking.
- Before saying something is done, run `npm run check` (lint, types, tests, build) and report real results, including failures.
- Test money, dates, reports, isolation and the Telegram parser first.
- If a key or account is missing, build everything that does not need it, then say exactly what the user must set up.
- Record important choices in `docs/DECISIONS.md`.
- Explain in simple English; the user is a web developer.
