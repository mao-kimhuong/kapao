import { defineConfig } from "drizzle-kit";

// Migrations run against DATABASE_URL from .env.local (the Neon dev branch).
// Never point this at production without asking first.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  schemaFilter: ["public"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
