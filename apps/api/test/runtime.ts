import { createHash, timingSafeEqual } from "node:crypto";

import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import { Pool } from "pg";
import { inject } from "vite-plus/test";

import { app } from "#/app.ts";
import { createAuth } from "#/infra/auth/auth.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { createEmailSender } from "#/infra/email/email-sender.factory.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import { recordSecurityAudit } from "#/modules/audit-log/services/security-audit.service.ts";
import { createEmailSendRecorder } from "#/modules/email/factories/email-send-recorder.factory.ts";
import type { orpcRouter } from "#/modules/orpc.router.ts";

export const TEST_ORIGIN = "http://localhost:3000";

const FAST_HASH_PREFIX = "fast-test:";

function installFastPasswordHasher(auth: ReturnType<typeof createAuth>) {
  void auth.$context.then((context) => {
    const original = context.password;
    context.password = {
      ...original,
      async hash(password: string) {
        const salt = crypto.randomUUID();
        const digest = createHash("sha256").update(`${salt}:${password}`).digest("hex");
        return `${FAST_HASH_PREFIX}${salt}:${digest}`;
      },
      async verify({ hash, password }: { hash: string; password: string }) {
        if (!hash.startsWith(FAST_HASH_PREFIX)) {
          return await original.verify({ hash, password });
        }
        const [salt, expected] = hash.slice(FAST_HASH_PREFIX.length).split(":");
        if (!salt || !expected) {
          return false;
        }
        const actual = createHash("sha256").update(`${salt}:${password}`).digest("hex");
        return (
          actual.length === expected.length &&
          timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
        );
      },
    };
  });
}

// emailLog selects the log email provider and receives its messages; without it no provider is
// configured. databaseUrl replaces the shared test database for tests that need their own;
// origin and appEnv model a development checkout, such as one of several on localhost.
// passwordHasher defaults to a salted SHA-256 test hasher for in-process integration tests;
// pass "scrypt" in runtime-entry, cross-process and password-hashing tests.
export function createTestRuntime({
  databaseUrl = inject("databaseUrl"),
  emailLog,
  origin = TEST_ORIGIN,
  appEnv = "test",
  passwordHasher = "fast",
}: {
  databaseUrl?: string;
  emailLog?: Logger;
  origin?: string;
  appEnv?: "test" | "development";
  passwordHasher?: "fast" | "scrypt";
} = {}) {
  const config = loadConfig({
    DATABASE_URL: databaseUrl,
    BETTER_AUTH_SECRET: inject("authSecret"),
    BETTER_AUTH_URL: origin,
    TRUSTED_IP_HEADER: "x-real-ip",
    APP_VERSION: "test",
    APP_COMMIT: "test",
    APP_ENV: appEnv,
    ...(emailLog && { EMAIL_PROVIDER: "log" }),
    LOG_LEVEL: "error",
  });
  const pool = new Pool({ connectionString: config.DATABASE_URL });
  const db = createDb(pool);
  const sendEmail =
    emailLog && createEmailSender(config, emailLog, createEmailSendRecorder(db, config.APP_COMMIT));
  const auth = createAuth(db, config, sendEmail, (request, event) =>
    recordSecurityAudit(db, request, event),
  );
  if (passwordHasher === "fast") {
    installFastPasswordHasher(auth);
  }
  const bindings = { config, db, auth, sendEmail, runtime: "node" as const };
  return {
    ...bindings,
    pool,
    request: async (request: Request) => await app.fetch(request, bindings),
  };
}

// Required writes get a fresh key per call; explicit keys let tests exercise optional writes and replays.
export function createRpcClient(
  send: (request: Request) => Promise<Response>,
  headers: HeadersInit = {},
) {
  return createORPCClient<RouterClient<typeof orpcRouter>>(
    new RPCLink({
      url: "/api/rpc",
      origin: TEST_ORIGIN,
      headers: (_options, path) => ({
        ...([
          "user.create",
          "user.resetPassword",
          "user.sendWelcomeEmail",
          "role.create",
          "email.sendTestEmail",
        ].includes(path.join(".")) && {
          "idempotency-key": crypto.randomUUID(),
        }),
        ...Object.fromEntries(new Headers(headers)),
      }),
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
