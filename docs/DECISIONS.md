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
