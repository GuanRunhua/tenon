import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import { defineConfig } from "drizzle-kit";

// Drizzle Kit loads .env itself before this file runs, and its values would beat .env.local, so a
// leftover .env could point migrations at a different database than the API uses.
if (existsSync(".env")) {
  throw new Error("apps/api/.env is no longer read: move its values to .env.local and delete it");
}
// An exported variable still wins over the file.
if (existsSync(".env.local")) {
  loadEnvFile(".env.local");
}

const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/infra/db/schema/*.table.ts",
  out: "./drizzle",
  dbCredentials: databaseUrl ? { url: databaseUrl } : undefined,
});
