import { serve } from "@hono/node-server";
import { Pool } from "pg";

import { createAuth } from "#/infra/auth/auth.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { describeError } from "#/infra/log/utils/describe-error.util.ts";
import { createMailer } from "#/infra/mail/mailer.factory.ts";

import { app } from "./app.ts";

const config = loadConfig(process.env);
const pool = new Pool({ connectionString: config.DATABASE_URL });
const db = createDb(pool);
// One mailer serves the whole process, so the development log provider's lines carry a fixed ID
// rather than the request's. They are the delivery, so they ignore LOG_LEVEL.
const auth = createAuth(db, config, createMailer(config, createLogger("mail", "info")));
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
