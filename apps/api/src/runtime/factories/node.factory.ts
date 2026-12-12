import { serve } from "@hono/node-server";
import { Pool } from "pg";

import { app } from "#/app.ts";
import { createAuth } from "#/infra/auth/auth.factory.ts";
import { createBackgroundTasks } from "#/infra/background/background-tasks.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { createEmailSender } from "#/infra/email/email-sender.factory.ts";
import { createResendWebhookReader } from "#/infra/email/factories/resend-webhook-reader.factory.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { recordSecurityAudit } from "#/modules/audit-log/services/security-audit.service.ts";
import { createEmailSendRecorder } from "#/modules/email/factories/email-send-recorder.factory.ts";

// Both entries share connection, migration-readiness, and shutdown handling.
export async function startNode(mode: "standard" | "demo") {
  let log = createLogger({
    requestId: "startup",
    level: "error",
    service: "tenon-api",
    runtime: "node",
  });
  // Fatal process errors are the last diagnostic boundary; continuing would hide a broken runtime.
  process.once("uncaughtException", (error) => {
    log.error("Uncaught API exception", { error, phase: "process" });
    process.exit(1);
  });
  let config: Config;
  try {
    config = loadConfig(process.env, mode);
  } catch (error) {
    log.error("API startup failed", { error, phase: "configuration" });
    process.exit(1);
  }
  const logOptions = {
    level: config.LOG_LEVEL,
    service: "tenon-api",
    runtime: "node" as const,
    environment: config.APP_ENV,
    version: config.APP_VERSION,
    commit: config.APP_COMMIT,
  };
  log = createLogger({ ...logOptions, requestId: "startup" });
  const pool = new Pool({ connectionString: config.DATABASE_URL });
  // An idle client's lost connection is otherwise an uncaught exception; the pool already discards it.
  pool.on("error", (error) => {
    log.error("Idle database connection failed", { error, phase: "database" });
  });
  const db = createDb(pool);
  const tasks = createBackgroundTasks();
  if (config.APP_ENV === "development") {
    try {
      // Keep filesystem migration reads out of the shared app and Worker import graph.
      const { checkMigrations } = await import("#/infra/db/utils/check-migrations.util.ts");
      await checkMigrations(db);
    } catch (error) {
      log.error("API startup failed", { error, phase: "migrations" });
      await pool.end();
      process.exit(1);
    }
  }
  // The development provider's lines are the delivery, so they ignore LOG_LEVEL.
  const sendEmail =
    mode === "standard"
      ? createEmailSender(
          config,
          createLogger({
            ...logOptions,
            requestId: "email",
            level: config.EMAIL_PROVIDER === "log" ? "info" : config.LOG_LEVEL,
          }),
          createEmailSendRecorder(db, config.APP_COMMIT),
        )
      : undefined;
  const readResendWebhook = mode === "standard" ? createResendWebhookReader(config) : undefined;
  const auth = createAuth(
    db,
    config,
    sendEmail,
    (request, event) => recordSecurityAudit(db, request, event),
    tasks,
  );

  const server = serve(
    {
      fetch: (request) =>
        app.fetch(request, { config, db, auth, sendEmail, readResendWebhook, runtime: "node" }),
      port: config.PORT,
      ...(mode === "demo" && config.APP_ENV === "development" && { hostname: "localhost" }),
    },
    (address) => log.info("API listening", { port: address.port }),
  );

  let shutdownRun: Promise<void> | undefined;

  // A second signal or a listener error during shutdown joins the first run instead of ending the pool
  // while requests still drain.
  function shutdown() {
    shutdownRun ??= drainAndClose();
    return shutdownRun;
  }

  // Drain active requests before releasing their pool; a failed listener has nothing to drain.
  async function drainAndClose() {
    try {
      try {
        if (server.listening) {
          await new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
          });
        }
      } finally {
        const timeout = Promise.withResolvers<void>();
        const timer = setTimeout(timeout.resolve, 30_000);
        try {
          await Promise.race([tasks.settled(), timeout.promise]);
        } finally {
          clearTimeout(timer);
          await pool.end();
        }
      }
    } catch (error) {
      log.error("API shutdown failed", { error, phase: "shutdown" });
      process.exitCode = 1;
    }
  }

  // Listener errors are asynchronous startup failures and must close the pool before failing exit.
  server.once("error", (error) => {
    log.error("API listener failed", { error, phase: "listener" });
    process.exitCode = 1;
    void shutdown();
  });

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void shutdown();
    });
  }
}
