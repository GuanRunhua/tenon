import type { ExecutionContext } from "hono";
import { Client } from "pg";

import { createAuth } from "#infra/auth/create-auth.ts";
import { loadConfig } from "#infra/config/load-config.ts";
import { createDb } from "#infra/db/create-db.ts";
import { createLogger } from "#infra/log/create-logger.ts";
import { describeError } from "#infra/log/describe-error.ts";
import { getRequestId } from "#infra/log/get-request-id.ts";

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
      return await app.fetch(
        new Request(request, { headers }),
        { config, db, auth: createAuth(db, config) },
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
