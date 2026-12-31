// Backup + restore test against the real database (DATABASE_URL).
// Exports every Kapao table, restores it into a fresh Postgres (PGlite, in
// memory) built from the same migrations, and compares every table.
//
// Run: npm run db:backup-test  (see docs/BACKUP.md)
//      add --keep <file.json.gz> to also save the export. It contains personal
//      data: store it encrypted and delete it when no longer needed.
// Exit code 0 = every table matches.

import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { neon } from "@neondatabase/serverless";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { compareDatabases, exportBackup, restoreBackup } from "../src/server/backup.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
const keepIndex = process.argv.indexOf("--keep");
const keepPath = keepIndex > -1 ? process.argv[keepIndex + 1] : null;
const started = Date.now();

const sql = neon(process.env.DATABASE_URL);
const source = (text, params) => sql.query(text, params);

const backup = await exportBackup(source);
if (keepPath) {
  writeFileSync(keepPath, gzipSync(JSON.stringify(backup)));
  console.log(`export saved to ${keepPath}`);
}

const pg = new PGlite();
await pg.exec(`create schema neon_auth; create table neon_auth."user" (id uuid primary key, name text not null default '', email text not null default '');`);
await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
const target = async (text, params) => (await pg.query(text, params)).rows;
await restoreBackup(target, backup);

const results = await compareDatabases(source, target);
for (const r of results) {
  console.log(`${r.ok ? "ok  " : "FAIL"} ${r.table.padEnd(20)} ${String(r.rows).padStart(6)} rows${r.ok ? "" : ` (restored ${r.restoredRows})`}`);
}
console.log(`users: ${backup.users.length}, time: ${((Date.now() - started) / 1000).toFixed(1)}s`);
await pg.close();
const failed = results.filter((r) => !r.ok).length;
if (failed > 0) {
  console.error(`${failed} table(s) did not match`);
  process.exit(1);
}
console.log("backup restore test passed");
