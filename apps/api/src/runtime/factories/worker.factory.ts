import type { ExecutionContext } from "hono";
import { Client } from "pg";

import { app } from "#/app.ts";
import { createAuth } from "#/infra/auth/auth.factory.ts";
import { createBackgroundTasks } from "#/infra/background/background-tasks.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { createEmailSender } from "#/infra/email/email-sender.factory.ts";
import { createResendWebhookReader } from "#/infra/email/factories/resend-webhook-reader.factory.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { getRequestId } from "#/infra/log/utils/request-id.util.ts";
import { createTraceparent, getTraceId } from "#/infra/log/utils/trace-context.util.ts";
import { recordSecurityAudit } from "#/modules/audit-log/services/security-audit.service.ts";
import { createEmailSendRecorder } from "#/modules/email/factories/email-send-recorder.factory.ts";
import { toTenonException, toPublicError } from "@tenon/exceptions";

type WorkerBindings = {
  HYPERDRIVE: { connectionString: string };
  [key: string]: unknown;
};

// The public Demo entry selects its mode before any request or binding is read.
export function createWorker(mode: "standard" | "demo") {
  return {
    async fetch(request: Request, env: WorkerBindings, context: ExecutionContext) {
      const requestId = getRequestId(request.headers);
      const traceId = getTraceId(request.headers);
      let log = createLogger({
        requestId,
        traceId,
        level: "error",
        service: "tenon-api",
        runtime: "worker",
      });
      const tasks = createBackgroundTasks();
      let client: Client | undefined;
      let phase = "configuration";
      try {
        const config = loadConfig({ ...env, DATABASE_URL: env.HYPERDRIVE.connectionString }, mode);
        const logOptions = {
          requestId,
          traceId,
          level: config.LOG_LEVEL,
          service: "tenon-api",
          runtime: "worker" as const,
          environment: config.APP_ENV,
          version: config.APP_VERSION,
          commit: config.APP_COMMIT,
        };
        log = createLogger(logOptions);
        phase = "database";
        client = new Client({ connectionString: config.DATABASE_URL });
        await client.connect();
        const db = createDb(client);
        const headers = new Headers(request.headers);
        headers.set("x-request-id", requestId);
        // A valid incoming traceparent already carries this trace ID; a generated one is forwarded.
        if (request.headers.get("traceparent")?.split("-")[1] !== traceId) {
          headers.set("traceparent", createTraceparent(traceId));
        }
        phase = "application";
        // The development log provider's lines are the delivery, so they ignore LOG_LEVEL.
        const sendEmail =
          mode === "standard"
            ? createEmailSender(
                config,
                createLogger({
                  ...logOptions,
                  level: config.EMAIL_PROVIDER === "log" ? "info" : config.LOG_LEVEL,
                }),
                createEmailSendRecorder(db, config.APP_COMMIT),
              )
            : undefined;
        return await app.fetch(
          new Request(request, { headers }),
          {
            config,
            db,
            sendEmail,
            readResendWebhook: mode === "standard" ? createResendWebhookReader(config) : undefined,
            auth: createAuth(
              db,
              config,
              sendEmail,
              (request, event) => recordSecurityAudit(db, request, event),
              tasks,
            ),
            runtime: "worker",
          },
          context,
        );
      } catch (error) {
        const exception = toTenonException(error);
        log.error("Worker request failed", { error: exception, phase });
        return Response.json(toPublicError(exception, requestId), {
          status: 500,
          headers: {
            "x-request-id": requestId,
            ...(mode === "demo" && { "Cache-Control": "private, no-store" }),
          },
        });
      } finally {
        if (client) {
          const connectedClient = client;
          context.waitUntil(
            tasks
              .settled()
              .then(() => connectedClient.end())
              .catch((error) =>
                log.error("Database connection cleanup failed", {
                  error,
                  phase: "cleanup",
                }),
              ),
          );
        }
      }
    },
  };
}
