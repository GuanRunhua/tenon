import { RPCHandler } from "@orpc/server/fetch";
import { ResponseHeadersPlugin } from "@orpc/server/plugins";
import { Hono } from "hono";
import { routePath } from "hono/route";

import { createLogger } from "#/infra/log/logger.factory.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import { describeError } from "#/infra/log/utils/describe-error.util.ts";
import { getRequestId } from "#/infra/log/utils/request-id.util.ts";
import {
  mapRpcErrors,
  RPC_ERROR_STATUS_MAP,
} from "#/infra/orpc/interceptors/error-mapping.interceptor.ts";
import type { RequestContext } from "#/infra/orpc/types/request-context.types.ts";
import { orpcRouter } from "#/modules/orpc.router.ts";

export type AppBindings = Pick<RequestContext, "config" | "db" | "auth">;

const rpcHandler = new RPCHandler(orpcRouter, {
  plugins: [new ResponseHeadersPlugin()],
  clientInterceptors: [mapRpcErrors],
  errorStatusMap: RPC_ERROR_STATUS_MAP,
});

export const app = new Hono<{
  Bindings: AppBindings;
  Variables: { log: Logger };
}>();

app.use("*", async (context, next) => {
  const requestId = getRequestId(context.req.raw.headers);
  context.set("log", createLogger(requestId, context.env.config.LOG_LEVEL));
  context.header("x-request-id", requestId);
  await next();
});

app.all("/api/auth/admin/*", (context) => context.json({ error: "NOT_FOUND" }, 404));

app.on(["GET", "POST"], "/api/auth/*", async (context) => {
  const response = await context.env.auth.handler(context.req.raw);
  if (response.status >= 500) {
    context.get("log").error("Authentication request failed", {
      path: routePath(context),
      status: response.status,
    });
  }
  return response;
});

app.all("/api/rpc/*", async (context) => {
  if (context.req.method !== "POST") {
    context.header("Allow", "POST");
    return context.json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  const result = await rpcHandler.handle(context.req.raw, {
    prefix: "/api/rpc",
    context: { ...context.env, log: context.get("log"), headers: context.req.raw.headers },
  });
  return result.matched ? result.response : context.json({ error: "NOT_FOUND" }, 404);
});

app.get("/api/health", (context) =>
  context.json({ version: context.env.config.APP_VERSION, commit: context.env.config.APP_COMMIT }),
);

app.notFound((context) => context.json({ error: "NOT_FOUND" }, 404));

app.onError((error, context) => {
  context.get("log").error("Unexpected HTTP error", {
    ...describeError(error),
    path: routePath(context),
  });
  return context.json({ error: "INTERNAL_SERVER_ERROR" }, 500);
});
