import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";

import type { Db } from "#/infra/db/db.factory.ts";

// Node-only: the API commands run from apps/api, as does drizzle.config.ts.
export async function checkMigrations(db: Db) {
  const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
  const metadata = await db.execute<{ exists: boolean }>(
    sql`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists`,
  );
  const applied = metadata.rows[0]?.exists
    ? await db.execute<{ name: string | null }>(sql`SELECT name FROM drizzle.__drizzle_migrations`)
    : undefined;
  // Installed Drizzle decides pending migrations by name, including old baseline hashes.
  const appliedNames = new Set(applied?.rows.map((migration) => migration.name));
  const pending = migrations.filter((migration) => !appliedNames.has(migration.name));
  if (pending.length > 0) {
    throw new Error(
      `Pending database migrations: ${pending.map((migration) => migration.name).join(", ")}. ` +
        "After explicit authorization, run pnpm --filter api db:migrate, then restart the API. " +
        "This check does not apply migrations.",
    );
  }
}
