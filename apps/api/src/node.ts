import { serve } from "@hono/node-server";
import { Pool } from "pg";

import { createAuth } from "#infra/auth/create-auth.ts";
import { loadConfig } from "#infra/config/load-config.ts";
import { createDb } from "#infra/db/create-db.ts";
import { createLogger } from "#infra/log/create-logger.ts";
import { describeError } from "#infra/log/describe-error.ts";

import { app } from "./app.ts";

const config = loadConfig(process.env);
const pool = new Pool({ connectionString: config.DATABASE_URL });
const db = createDb(pool);
const auth = createAuth(db, config);
const log = createLogger("startup", config.LOG_LEVEL);

const server = serve(
  { fetch: (request) => app.fetch(request, { config, db, auth }), port: config.PORT },
  (address) => log.info("API listening", { port: address.port }),
);

async function shutdown() {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  await pool.end();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void shutdown().catch((error) => {
      log.error("API shutdown failed", describeError(error));
      process.exitCode = 1;
    });
  });
}
