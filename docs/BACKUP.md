# Backups and restore

## 1. Main recovery: Neon point-in-time restore

Neon keeps a history of the database (the "restore window"; its length depends on the Neon plan). Any moment inside it can be restored, and Neon Auth's `neon_auth` schema comes back with it.

**Test it before launch, then every three months:**

1. Neon Console → your project → **Branches** → production branch → **Restore**, or create a new branch "from a point in time" (for example 1 hour ago). Name it `restore-test-YYYYMMDD`.
2. Copy that branch's connection string. Do **not** put it in `.env.local` over the dev one; run the check with it inline:
   `DATABASE_URL='<restore-test connection string>' npx tsx scripts/backup-restore-test.mjs`
   It reads every Kapao table on the restored branch, restores them again into a fresh in-memory Postgres and compares them. "backup restore test passed" means the restored data is complete and readable.
3. Spot check in the Neon SQL editor on the restored branch, for example `select count(*) from transactions;`, and compare with production.
4. Delete the `restore-test-…` branch.
5. Write the date and result below.

**In a real incident:** restore the production branch to a time just before the problem (Neon Console → Restore), or restore to a new branch, check it as above, then point Vercel's `DATABASE_URL` at it. Re-run `npm run db:migrate` only if the restore point is older than the last migration.

## 2. Second layer: logical export

`npm run db:backup-test -- --keep kapao-backup.json.gz` exports every Kapao table (and the user ids, names and emails from `neon_auth.user`) to one gzip file, and proves it restores. The file holds personal data: keep it encrypted, outside the repository, and delete old copies. Passwords and sessions are not in it; after restoring from this file into a new Neon project, people sign in again with "Forgot password".

What is covered is tested on every `npm run check` by `src/server/backup.test.ts`: every backed-up table is filled through the real services, exported, restored into a database built from the migrations, and compared row by row.

Not backed up (short-lived, rebuilt on their own): `telegram_updates`, `rate_limits`.

## Restore test log

| Date | Kind | Result |
|---|---|---|
| 2026-12-31 | Logical export of the dev branch, restored into a fresh database | passed (18 tables, 7 users) |
| | Neon point-in-time restore of production | to do before launch |
