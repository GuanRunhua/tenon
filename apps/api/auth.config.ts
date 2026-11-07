import { Pool } from "pg";

import { createAuth } from "#/infra/auth/auth.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { createDb } from "#/infra/db/db.factory.ts";

// Schema generation reads the real auth options without opening a connection.
const config = loadConfig({
  DATABASE_URL: "postgresql://schema@127.0.0.1:1/schema",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "schema-generation-only-not-a-runtime-secret",
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_VERSION: "schema",
  APP_COMMIT: "schema",
});

// Email options add no tables, so schema generation runs without a provider.
export const auth = createAuth(
  createDb(new Pool({ connectionString: config.DATABASE_URL })),
  config,
  undefined,
);
