import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import { Pool } from "pg";
import { inject } from "vitest";

import { createAuth } from "#infra/auth/create-auth.ts";
import { loadConfig } from "#infra/config/load-config.ts";
import { createDb } from "#infra/db/create-db.ts";
import type { router } from "#modules/index.ts";

import { app } from "../src/app.ts";

export const TEST_ORIGIN = "http://localhost:3000";

export function createTestRuntime() {
  const config = loadConfig({
    DATABASE_URL: inject("databaseUrl"),
    BETTER_AUTH_SECRET: inject("authSecret"),
    BETTER_AUTH_URL: TEST_ORIGIN,
    TRUSTED_IP_HEADER: "x-real-ip",
    APP_VERSION: "test",
    APP_COMMIT: "test",
    LOG_LEVEL: "error",
  });
  const pool = new Pool({ connectionString: config.DATABASE_URL });
  const db = createDb(pool);
  const auth = createAuth(db, config);
  const bindings = { config, db, auth };
  return {
    ...bindings,
    pool,
    request: async (request: Request) => await app.fetch(request, bindings),
  };
}

export function createRpcClient(
  send: (request: Request) => Promise<Response>,
  headers: HeadersInit = {},
) {
  return createORPCClient<RouterClient<typeof router>>(
    new RPCLink({
      url: "/api/rpc",
      origin: TEST_ORIGIN,
      headers: new Headers(headers),
      fetch: (request, init) => send(new Request(request, init)),
    }),
  );
}

export function createAuthRequest(path: string, body?: unknown, headers: HeadersInit = {}) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set("origin", TEST_ORIGIN);
  if (body !== undefined) {
    requestHeaders.set("content-type", "application/json");
  }
  return new Request(`${TEST_ORIGIN}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function getSessionCookie(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0] ?? "")
    .join("; ");
}
