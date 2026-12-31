import { neon } from "@neondatabase/serverless";
import type { SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export { schema };
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let current: Db | undefined;

/** The database. Created on first use so builds work without DATABASE_URL. */
export function db(): Db {
  if (!current) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    current = drizzle(neon(url), { schema }) as unknown as Db;
  }
  return current;
}

/** Tests swap in a PGlite database. */
export function setDbForTests(next: Db): void {
  current = next;
}

/** Runs raw SQL and returns its rows. Both drivers return `{ rows }`. */
export async function rows<T>(query: SQL): Promise<T[]> {
  const result = (await db().execute(query)) as unknown as { rows: T[] };
  return result.rows;
}
