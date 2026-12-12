import { RPCHandler } from "@orpc/server/fetch";
import { ResponseHeadersPlugin } from "@orpc/server/plugins";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { contextStorage } from "hono/context-storage";
import { routePath } from "hono/route";

import { takeAuthLibraryError } from "#/infra/auth/utils/auth-error.util.ts";
import type { ReadEmailWebhook } from "#/infra/email/types/email.types.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { getIpPrefix } from "#/infra/log/utils/ip-prefix.util.ts";
import { getRequestId } from "#/infra/log/utils/request-id.util.ts";
import { getTraceId } from "#/infra/log/utils/trace-context.util.ts";
import { ERROR_STATUS_MAP } from "#/infra/orpc/constants/error-status.constants.ts";
import {
  mapRpcErrors,
  mapRpcHandlerErrors,
} from "#/infra/orpc/interceptors/error-mapping.interceptor.ts";
import type { RequestContext } from "#/infra/orpc/types/request-context.types.ts";
import type { TenonRequestVariables } from "#/infra/orpc/types/request-variables.types.ts";
import { recordEmailEvent } from "#/modules/email/services/email-event.service.ts";
import { orpcRouter } from "#/modules/orpc.router.ts";
import {
  TENON_ERRORS,
  TenonNotFoundException,
  TenonValidationException,
  toTenonException,
  toPublicError,
} from "@tenon/exceptions";

export type TenonAppBindings = Pick<RequestContext, "config" | "db" | "auth" | "sendEmail"> & {
  // Present only when Resend delivers the email and its webhook secret is configured.
  readResendWebhook?: ReadEmailWebhook;
  runtime: "node" | "worker";
};

const rpcHandler = new RPCHandler(orpcRouter, {
  plugins: [new ResponseHeadersPlugin()],
  clientInterceptors: [mapRpcErrors],
  interceptors: [mapRpcHandlerErrors],
  errorStatusMap: ERROR_STATUS_MAP,
});

export const app = new Hono<{
  Bindings: TenonAppBindings;
  Variables: TenonRequestVariables;
}>();

app.use(contextStorage());

app.use("*", async (context, next) => {
  const startedAt = Date.now();
  const requestId = getRequestId(context.req.raw.headers);
  const traceId = getTraceId(context.req.raw.headers);
  const config = context.env.config;
  context.set("requestId", requestId);
  context.set("traceId", traceId);
  context.set(
    "log",
    createLogger({
      requestId,
      traceId,
      level: config.LOG_LEVEL,
      service: "tenon-api",
      runtime: context.env.runtime,
      environment: config.APP_ENV,
      version: config.APP_VERSION,
      commit: config.APP_COMMIT,
    }),
  );
  await next();
  // A library failure that no failure record took, such as a swallowed background task, gets its own.
  const libraryError = takeAuthLibraryError();
  if (libraryError) {
    context
      .get("log")
      .error("Authentication library error", { libraryError, phase: "auth.library" });
  }
  // One access line per request names a route pattern or procedure and a network prefix, so raw
  // paths, query strings and full client addresses stay out of logs.
  const actorId = context.get("actorId");
  const ipPrefix = getIpPrefix(context.req.header(config.TRUSTED_IP_HEADER));
  context.get("log").info("Request completed", {
    method: context.req.method,
    route: context.get("operation") ?? routePath(context),
    status: context.res.status,
    durationMs: Date.now() - startedAt,
    ...(actorId !== undefined && { userId: actorId }),
    ...(ipPrefix !== undefined && { ipPrefix }),
  });
  // Responses created by protocol adapters replace Hono headers, so attach the ID after dispatch.
  context.header("x-request-id", requestId);
  if (config.DEMO_ACTOR_ID) {
    context.header("Cache-Control", "private, no-store");
  }
});

// Hono skips onError for non-Error throws; normalize them inside the request-context boundary.
app.use("*", async (_context, next) => {
  try {
    await next();
  } catch (error) {
    throw error instanceof Error ? error : toTenonException(error);
  }
});

// Every body is capped before a handler, including the webhook's signature check, reads it into
// memory. 1 MiB is far above any RPC, auth or delivery-event payload.
app.use(
  "*",
  bodyLimit({
    maxSize: 1024 * 1024,
    onError: (context) =>
      context.json(
        toPublicError(
          new TenonValidationException(TENON_ERRORS.PAYLOAD_TOO_LARGE),
          context.get("requestId"),
        ),
        ERROR_STATUS_MAP.PAYLOAD_TOO_LARGE,
      ),
  }),
);

// Admit only the native endpoints that can operate on a visitor's own session.
const DEMO_HTTP_ROUTES = new Set([
  "GET /api/health",
  "GET /api/auth/get-session",
  "POST /api/auth/sign-in/email",
  "POST /api/auth/sign-out",
]);

app.use("*", async (context, next) => {
  if (context.env.config.DEMO_ACTOR_ID) {
    const { pathname } = new URL(context.req.url);
    const method = context.req.method;
    if (
      !DEMO_HTTP_ROUTES.has(`${method} ${pathname}`) &&
      !(method === "POST" && pathname.startsWith("/api/rpc/"))
    ) {
      return context.notFound();
    }
  }
  await next();
});

app.all("/api/auth/admin/*", (context) =>
  context.json(
    toPublicError(new TenonNotFoundException(TENON_ERRORS.NOT_FOUND), context.get("requestId")),
    ERROR_STATUS_MAP.NOT_FOUND,
  ),
);

// Tenon owns audited profile writes, UUID-scoped devices and passkey management; close native
// bypasses on every method.
app.all("/api/auth/*", async (context, next) => {
  let path = context.req.path;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Malformed escapes cannot name one of the replaced endpoints; native routing owns rejection.
  }
  path = path.replace(/\/+/g, "/").replace(/\/$/, "");
  if (
    [
      "update-user",
      "list-sessions",
      "revoke-session",
      "revoke-sessions",
      "revoke-other-sessions",
      "passkey/list-user-passkeys",
      "passkey/update-passkey",
      "passkey/delete-passkey",
      // Server-only password check: over HTTP it guesses passwords without sign-in limits or audit.
      "verify-password",
    ].some((endpoint) => path === `/api/auth/${endpoint}`)
  ) {
    return context.json(
      toPublicError(new TenonNotFoundException(TENON_ERRORS.NOT_FOUND), context.get("requestId")),
      ERROR_STATUS_MAP.NOT_FOUND,
    );
  }
  await next();
});

app.on(["GET", "POST"], "/api/auth/*", async (context) => {
  context.set("isAuthErrorRecorded", false);
  try {
    const response = await context.env.auth.handler(context.req.raw);
    if (response.status >= 500 && !context.get("isAuthErrorRecorded")) {
      // Some endpoints already converted the error; report only the response facts we still own.
      context.set("isAuthErrorRecorded", true);
      context.get("log").error("Authentication request failed", {
        libraryError: takeAuthLibraryError(),
        path: routePath(context),
        status: response.status,
        phase: "auth.response",
      });
    }
    return response;
  } catch (error) {
    if (!context.get("isAuthErrorRecorded")) {
      context.set("isAuthErrorRecorded", true);
      context.get("log").error("Authentication request failed", {
        error,
        libraryError: takeAuthLibraryError(),
        path: routePath(context),
        phase: "auth.handler",
      });
    }
    // Match Better Auth's native unexpected-error response; its protocol stays independent of RPC.
    return new Response(null, { status: 500, statusText: "Internal Server Error" });
  }
});

app.all("/api/rpc/*", async (context) => {
  if (context.req.method !== "POST") {
    context.header("Allow", "POST");
    return context.json(
      toPublicError(
        new TenonValidationException(TENON_ERRORS.METHOD_NOT_ALLOWED),
        context.get("requestId"),
      ),
      ERROR_STATUS_MAP.METHOD_NOT_ALLOWED,
    );
  }
  const result = await rpcHandler.handle(context.req.raw, {
    prefix: "/api/rpc",
    context: {
      ...context.env,
      log: context.get("log"),
      requestId: context.get("requestId"),
      traceId: context.get("traceId"),
      headers: context.req.raw.headers,
    },
  });
  return result.matched
    ? result.response
    : context.json(
        toPublicError(new TenonNotFoundException(TENON_ERRORS.NOT_FOUND), context.get("requestId")),
        ERROR_STATUS_MAP.NOT_FOUND,
      );
});

// Resend reports each delivery event here; its signature is the request's only credential. Any
// stored, repeated, ignored or unmatched event answers 200, because an error makes Resend retry.
app.post("/api/webhooks/resend", async (context) => {
  const readResendWebhook = context.env.readResendWebhook;
  if (!readResendWebhook) {
    return context.notFound();
  }
  const webhook = readResendWebhook(await context.req.text(), context.req.raw.headers);
  if (webhook.outcome === "rejected") {
    context.get("log").warn("Email webhook rejected");
    throw new TenonValidationException(TENON_ERRORS.BAD_REQUEST);
  }
  if (webhook.outcome === "ignored") {
    context.get("log").warn("Email webhook event ignored", { type: webhook.type });
    return context.body(null, 200);
  }
  if ((await recordEmailEvent(context.env.db, webhook.event)) === "unmatched") {
    context.get("log").warn("Email webhook event unmatched", {
      type: webhook.event.type,
      providerEventId: webhook.event.providerEventId,
      providerMessageId: webhook.event.providerMessageId,
    });
  }
  return context.body(null, 200);
});

app.get("/api/health", (context) =>
  context.json({ version: context.env.config.APP_VERSION, commit: context.env.config.APP_COMMIT }),
);

app.notFound((context) =>
  context.json(
    toPublicError(new TenonNotFoundException(TENON_ERRORS.NOT_FOUND), context.get("requestId")),
    ERROR_STATUS_MAP.NOT_FOUND,
  ),
);

app.onError((error, context) => {
  const exception = toTenonException(error);
  if (exception.kind === "internal") {
    context.get("log").error("Unexpected HTTP error", {
      error: exception,
      libraryError: takeAuthLibraryError(),
      path: routePath(context),
    });
  }
  const dto = toPublicError(exception, context.get("requestId"));
  const status =
    Object.entries(ERROR_STATUS_MAP).find(([code]) => code === dto.code)?.[1] ??
    ERROR_STATUS_MAP.INTERNAL_SERVER_ERROR;
  return context.json(dto, status);
});
