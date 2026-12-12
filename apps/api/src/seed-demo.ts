import { Pool } from "pg";

import { createAuth } from "#/infra/auth/auth.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { requireLocalDemoDatabase, seedDemo } from "#/infra/db/seeds/demo.seed.ts";
import { checkMigrations } from "#/infra/db/utils/check-migrations.util.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";

const log = createLogger({
  requestId: "seed-demo",
  level: "info",
  service: "tenon-api",
  runtime: "node",
});
let pool: Pool | undefined;
try {
  const config = loadConfig(process.env, "demo");
  requireLocalDemoDatabase(config.DATABASE_URL);
  pool = new Pool({ connectionString: config.DATABASE_URL });
  const db = createDb(pool);
  await checkMigrations(db);
  const auth = createAuth(db, config, undefined);
  const created = await seedDemo(db, (await auth.$context).password);
  log.info(created ? "Demo fixtures seeded" : "Demo fixtures already present");
} catch (error) {
  log.error("Demo seed failed", { error });
  process.exitCode = 1;
} finally {
  await pool?.end();
}
