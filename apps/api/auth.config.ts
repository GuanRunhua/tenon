import { Pool } from "pg";

import { createAuth } from "#infra/auth/create-auth.ts";
import { loadConfig } from "#infra/config/load-config.ts";
import { createDb } from "#infra/db/create-db.ts";

// Schema generation reads the real auth options without opening a connection.
const config = loadConfig({
  DATABASE_URL: "postgresql://schema@127.0.0.1:1/schema",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "schema-generation-only-not-a-runtime-secret",
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_VERSION: "schema",
  APP_COMMIT: "schema",
});

export const auth = createAuth(
  createDb(new Pool({ connectionString: config.DATABASE_URL })),
  config,
);
