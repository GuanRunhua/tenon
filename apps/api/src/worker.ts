import type { ExecutionContext } from "hono";
import { Client } from "pg";

import { createAuth } from "#/infra/auth/auth.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { describeError } from "#/infra/log/utils/describe-error.util.ts";
import { getRequestId } from "#/infra/log/utils/request-id.util.ts";
import { createMailer } from "#/infra/mail/mailer.factory.ts";

import { app } from "./app.ts";

type WorkerBindings = {
  HYPERDRIVE: { connectionString: string };
  [key: string]: unknown;
};

export default {
  async fetch(request: Request, env: WorkerBindings, context: ExecutionContext) {
    const requestId = getRequestId(request.headers);
    const log = createLogger(requestId, "error");
    let client: Client | undefined;
    let phase = "configuration";
    try {
      const config = loadConfig({ ...env, DATABASE_URL: env.HYPERDRIVE.connectionString });
      phase = "database";
      client = new Client({ connectionString: config.DATABASE_URL });
      await client.connect();
      const db = createDb(client);
      const headers = new Headers(request.headers);
      headers.set("x-request-id", requestId);
      phase = "application";
      // The development log provider's lines are the delivery, so they ignore LOG_LEVEL.
      const sendMail = createMailer(config, createLogger(requestId, "info"));
      return await app.fetch(
        new Request(request, { headers }),
        { config, db, auth: createAuth(db, config, sendMail) },
        context,
      );
    } catch (error) {
      log.error("Worker request failed", {
        ...describeError(error),
        phase,
      });
      return Response.json(
        { error: "INTERNAL_SERVER_ERROR" },
        { status: 500, headers: { "x-request-id": requestId } },
      );
    } finally {
      if (client) {
        context.waitUntil(
          client.end().catch((error) =>
            log.error("Database connection cleanup failed", {
              ...describeError(error),
              phase: "cleanup",
            }),
          ),
        );
      }
    }
  },
};
