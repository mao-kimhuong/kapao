import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { schema, setDbForTests, type Db } from "../db";

/**
 * A fresh in-memory Postgres with the real migrations. A stand-in
 * neon_auth.user table plays the part of Neon Auth.
 */
export async function setupTestDb(): Promise<{ client: PGlite; newUser: () => Promise<string> }> {
  const client = new PGlite();
  await client.exec(`create schema neon_auth; create table neon_auth."user" (id uuid primary key, name text not null default 'Test', email text not null default 'test@example.com');`);
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: "drizzle" });
  setDbForTests(database as unknown as Db);
  return {
    client,
    newUser: async () => {
      const id = randomUUID();
      await client.query(`insert into neon_auth."user" (id) values ($1)`, [id]);
      return id;
    },
  };
}

export const SYSTEM = {
  food: "00000000-0000-4000-8000-000000000001",
  transport: "00000000-0000-4000-8000-000000000002",
  home: "00000000-0000-4000-8000-000000000003",
  otherExpense: "00000000-0000-4000-8000-000000000008",
  salary: "00000000-0000-4000-8000-000000000011",
  work: "00000000-0000-4000-8000-000000000012",
};
