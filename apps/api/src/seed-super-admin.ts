import { Pool } from "pg";
import { z } from "zod";

import { createAuth } from "#/infra/auth/auth.factory.ts";
import { seedSuperAdmin } from "#/infra/auth/seeds/super-admin.seed.ts";
import type {
  SeedSuperAdminInput,
  SeedSuperAdminRefusal,
} from "#/infra/auth/seeds/super-admin.seed.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@tenon/contracts";

// Node-only command that seeds the first super administrator: `pnpm --filter api db:seed`, which
// reads apps/api/.env.local when it exists. It takes the API configuration plus these variables.
const seedInputSchema = z.object({
  SUPER_ADMIN_EMAIL: z.email(),
  SUPER_ADMIN_PASSWORD: z.string().min(1),
  SUPER_ADMIN_NAME: z.string().min(1).default("Super Admin"),
});

const REFUSAL_MESSAGES: Record<SeedSuperAdminRefusal, string> = {
  SUPER_ADMIN_EXISTS: "A super administrator already exists",
  EMAIL_TAKEN: "SUPER_ADMIN_EMAIL belongs to an existing account",
  PASSWORD_POLICY: `SUPER_ADMIN_PASSWORD must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters`,
};

// The log lines are this command's output, so they are written whatever LOG_LEVEL says.
let log = createLogger({
  requestId: "seed-super-admin",
  level: "info",
  service: "tenon-api",
  runtime: "node",
});

function loadSeedInput(source: unknown): SeedSuperAdminInput {
  const result = seedInputSchema.safeParse(source);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid seed configuration: ${fields.join(", ")}`);
  }
  return {
    email: result.data.SUPER_ADMIN_EMAIL,
    password: result.data.SUPER_ADMIN_PASSWORD,
    name: result.data.SUPER_ADMIN_NAME,
  };
}

let config: Config;
let input: SeedSuperAdminInput;
try {
  config = loadConfig(process.env);
  input = loadSeedInput(process.env);
  log = createLogger({
    requestId: "seed-super-admin",
    level: "info",
    service: "tenon-api",
    runtime: "node",
    environment: config.APP_ENV,
    version: config.APP_VERSION,
    commit: config.APP_COMMIT,
  });
} catch (error) {
  // Both loaders name only the invalid variables, never their values.
  log.error(error instanceof Error ? error.message : "Invalid configuration");
  process.exit(1);
}

const pool = new Pool({ connectionString: config.DATABASE_URL });
try {
  const db = createDb(pool);
  // Seeding sends no email.
  const result = await seedSuperAdmin(db, createAuth(db, config, undefined), input);
  if (result.status === "created") {
    log.info("Super administrator created; the first sign-in requires password setup", {
      userId: result.userId,
    });
  } else {
    log.error(REFUSAL_MESSAGES[result.reason], { reason: result.reason });
    process.exitCode = 1;
  }
} catch (error) {
  log.error("Super administrator seed failed", { error });
  process.exitCode = 1;
} finally {
  await pool.end();
}
