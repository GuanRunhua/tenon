import { Pool } from "pg";
import { z } from "zod";

import { createDb } from "#/infra/db/db.factory.ts";
import { checkMigrations } from "#/infra/db/utils/check-migrations.util.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";

const log = createLogger({
  requestId: "db-check",
  level: "info",
  service: "tenon-api",
  runtime: "node",
});
const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(process.env.DATABASE_URL);
if (!databaseUrl.success) {
  log.error("Invalid DATABASE_URL");
  process.exit(1);
}
const pool = new Pool({ connectionString: databaseUrl.data });
try {
  await checkMigrations(createDb(pool));
  log.info("Database migrations are up to date");
} catch (error) {
  log.error("Database migration check failed", { error, phase: "migrations" });
  process.exitCode = 1;
} finally {
  await pool.end();
}
