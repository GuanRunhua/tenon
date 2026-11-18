import { DrizzleQueryError } from "drizzle-orm/errors";
import { DatabaseError } from "pg";
import { beforeAll, expect, it, vi } from "vite-plus/test";

import { createEmailMessage } from "#test/email-message.ts";
import {
  createResendEvent,
  RESEND_WEBHOOK_SECRET,
  signResendWebhook,
} from "#test/resend-webhook.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";

import { app } from "./app.ts";
import { createResendWebhookReader } from "./infra/email/factories/resend-webhook-reader.factory.ts";
import { createLogger } from "./infra/log/logger.factory.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let httpFailure: unknown = new Error("HTTP fixture not initialized");
// Test-only route exercises the real Hono fallback after Auth gains its own exception boundary.
app.get("/test/http-error/:token", () => {
  throw httpFailure;
});

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
const TRACEPARENT = `00-${TRACE_ID}-00f067aa0ba902b7-01`;

// Captures the raw console lines that the test's requests write.
function captureLogs() {
  const lines: string[] = [];
  for (const level of ["error", "warn", "info"] as const) {
    vi.spyOn(console, level).mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
  }
  return lines;
}

// The shared test runtime logs errors only; the access line is written at info.
async function requestAtInfo(request: Request) {
  return await app.fetch(request, { ...runtime, config: { ...runtime.config, LOG_LEVEL: "info" } });
}

it("preserves bounded request ids and replaces missing or invalid values", async () => {
  for (const requestId of ["trace_123-abc", "a".repeat(128)]) {
    const response = await runtime.request(
      new Request(`${TEST_ORIGIN}/api/health`, {
        headers: { "x-request-id": requestId },
      }),
    );
    expect(response.headers.get("x-request-id")).toBe(requestId);
  }
  for (const requestId of [undefined, "", "a".repeat(129), "invalid/request id"]) {
    const headers = new Headers();
    if (requestId !== undefined) {
      headers.set("x-request-id", requestId);
    }
    const response = await runtime.request(new Request(`${TEST_ORIGIN}/api/health`, { headers }));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  }
});

it("logs Drizzle diagnostics once without bound parameters, request metadata or response details", async () => {
  const secret = "private-sentinel@example.test";
  const cause = new DatabaseError(
    'duplicate key value violates unique constraint "users_email_unique"',
    0,
    "error",
  );
  cause.code = "23505";
  cause.constraint = "users_email_unique";
  cause.detail = secret;
  const error = new DrizzleQueryError(
    'select "id" from "users" where "email" = $1',
    [secret],
    cause,
  );
  httpFailure = error;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/test/http-error/request-only-secret?token=request-only-secret`, {
      headers: { "x-request-id": "invalid/id", cookie: "session=request-only-secret" },
    }),
  );

  expect(response.status).toBe(500);
  const requestId = response.headers.get("x-request-id");
  await expect(response.json()).resolves.toStrictEqual({
    code: "INTERNAL_SERVER_ERROR",
    codeNumber: 10007,
    kind: "internal",
    message: "Internal server error.",
    requestId,
  });
  expect(requestId).not.toBe("invalid/id");
  expect(log).toHaveBeenCalledTimes(1);
  const line = log.mock.calls[0]?.[0];
  expect(typeof line).toBe("string");
  if (typeof line !== "string") {
    throw new Error("Expected a structured log");
  }
  expect(JSON.parse(line)).toStrictEqual({
    timestamp: expect.any(String),
    level: "error",
    msg: "Unexpected HTTP error",
    requestId,
    trace_id: expect.stringMatching(/^[\da-f]{32}$/),
    service: "tenon-api",
    runtime: "node",
    environment: "test",
    version: "test",
    commit: "test",
    path: "/test/http-error/:token",
    error: {
      type: "TenonInternalException",
      code: "INTERNAL_SERVER_ERROR",
      kind: "internal",
      message: "Internal server error.",
      stack: expect.any(String),
      causes: [
        {
          type: "DrizzleQueryError",
          message: `Failed query: ${error.query}`,
          stack: error.stack?.replace(`\nparams: ${secret}`, ""),
        },
        { type: "DatabaseError", message: cause.message, stack: cause.stack },
      ],
    },
  });
  expect(line).not.toContain(secret);
  expect(line).not.toContain("request-only-secret");
});

it("normalizes non-Error HTTP throws without losing request correlation", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const cases = [
    { failure: "http-string-fault", causes: [{ type: "string", message: "http-string-fault" }] },
    { failure: { privateValue: "not-enumerated" }, causes: [{ type: "object" }] },
    { failure: null, causes: [{ type: "null" }] },
    { failure: undefined, causes: [] },
  ];
  expect(cases).toHaveLength(4);
  for (const [index, entry] of cases.entries()) {
    log.mockClear();
    httpFailure = entry.failure;
    const incomingId = index % 2 === 0 ? `http-unknown-${index}` : "invalid/id";
    const response = await runtime.request(
      new Request(`${TEST_ORIGIN}/test/http-error/request-only-secret`, {
        headers: { "x-request-id": incomingId },
      }),
    );
    expect(response.status).toBe(500);
    const requestId = response.headers.get("x-request-id");
    const generatedId = expect.stringMatching(/^[\da-f-]{36}$/);
    expect(requestId).toEqual(incomingId === "invalid/id" ? generatedId : incomingId);
    await expect(response.json()).resolves.toStrictEqual({
      code: "INTERNAL_SERVER_ERROR",
      codeNumber: 10007,
      kind: "internal",
      message: "Internal server error.",
      requestId,
    });
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0]?.[0];
    if (typeof line !== "string") {
      throw new Error("Expected a structured HTTP diagnostic");
    }
    expect(JSON.parse(line)).toMatchObject({
      requestId,
      msg: "Unexpected HTTP error",
      path: "/test/http-error/:token",
      error: {
        type: "TenonInternalException",
        message: "Internal server error.",
        stack: expect.any(String),
        causes: entry.causes,
      },
    });
    expect(line).not.toContain("not-enumerated");
    expect(line).not.toContain("request-only-secret");
  }
});

it("returns a correlated public error for malformed RPC bodies and HTTP boundaries", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/api/rpc/account/signInOptions`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-request-id": "decode-error" },
      body: '{"json":',
    }),
  );
  expect(response.status).toBe(400);
  expect(response.headers.get("x-request-id")).toBe("decode-error");
  await expect(response.json()).resolves.toMatchObject({
    json: {
      code: "BAD_REQUEST",
      data: {
        tenon: {
          code: "BAD_REQUEST",
          codeNumber: 10005,
          kind: "validation",
          message: "Invalid request.",
          requestId: "decode-error",
        },
      },
    },
  });
  for (const [path, status, code, codeNumber] of [
    ["/missing", 404, "NOT_FOUND", 10003],
    ["/api/rpc/account/me", 405, "METHOD_NOT_ALLOWED", 10006],
  ] as const) {
    const result = await runtime.request(new Request(`${TEST_ORIGIN}${path}`));
    expect(result.status).toBe(status);
    await expect(result.json()).resolves.toMatchObject({
      code,
      codeNumber,
      requestId: result.headers.get("x-request-id"),
    });
  }
  expect(log).not.toHaveBeenCalled();
});

it("refuses bodies over 1 MiB with PAYLOAD_TOO_LARGE, with or without Content-Length", async () => {
  const readResendWebhook = createResendWebhookReader({
    ...runtime.config,
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "test@example.test",
    RESEND_WEBHOOK_SECRET,
  });
  const limit = 1024 * 1024;
  // An in-process Request has no Content-Length unless the test sets one.
  const send = async (path: string, size: number, hasLength: boolean) =>
    await app.fetch(
      new Request(`${TEST_ORIGIN}${path}`, {
        method: "POST",
        headers: hasLength ? { "content-length": String(size) } : {},
        body: "x".repeat(size),
      }),
      { ...runtime, readResendWebhook },
    );
  const cases = [
    ["/api/rpc/account/me", true],
    ["/api/auth/sign-in/email", true],
    ["/api/webhooks/resend", true],
    // A sender that omits Content-Length is stopped while the webhook buffers the stream.
    ["/api/webhooks/resend", false],
  ] as const;
  expect(cases).toHaveLength(4);
  for (const [path, hasLength] of cases) {
    const refused = await send(path, limit + 1, hasLength);
    expect(refused.status).toBe(413);
    await expect(refused.json()).resolves.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      codeNumber: 10010,
      requestId: refused.headers.get("x-request-id"),
    });
  }
  // The limit itself is accepted; the unsigned body then fails verification.
  expect((await send("/api/webhooks/resend", limit, false)).status).toBe(400);
});

it("serves the Resend webhook only with a reader, rejects a changed body and stores a signed event", async () => {
  const message = await createEmailMessage(runtime.db);
  const body = createResendEvent("email.delivered", { tags: { email_message_id: message.id } });
  const createRequest = (headers: Headers) =>
    new Request(`${TEST_ORIGIN}/api/webhooks/resend`, { method: "POST", headers, body });
  expect((await runtime.request(createRequest(signResendWebhook(body)))).status).toBe(404);

  const readResendWebhook = createResendWebhookReader({
    ...runtime.config,
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "test@example.test",
    RESEND_WEBHOOK_SECRET,
  });
  const send = async (headers: Headers) =>
    await app.fetch(createRequest(headers), { ...runtime, readResendWebhook });
  const rejected = await send(signResendWebhook(`${body} `));
  expect(rejected.status).toBe(400);
  await expect(rejected.json()).resolves.toMatchObject({
    code: "BAD_REQUEST",
    requestId: rejected.headers.get("x-request-id"),
  });
  const accepted = await send(signResendWebhook(body));
  expect(accepted.status).toBe(200);
  expect(await accepted.text()).toBe("");
  expect(
    await runtime.db.query.emailEvents.findMany({
      columns: { type: true },
      where: { emailMessageId: message.id },
    }),
  ).toStrictEqual([{ type: "delivered" }]);
});

it("logs a valid traceparent's trace ID on every request line and generates one otherwise", async () => {
  const lines = captureLogs();
  httpFailure = new Error("traced failure");
  const traceparents = [
    TRACEPARENT,
    undefined,
    TRACEPARENT.toUpperCase(),
    `00-${"0".repeat(32)}-00f067aa0ba902b7-01`,
    `ff-${TRACE_ID}-00f067aa0ba902b7-01`,
    "malformed",
  ];
  expect(traceparents).toHaveLength(6);
  const traceIds: unknown[] = [];
  for (const [index, traceparent] of traceparents.entries()) {
    lines.length = 0;
    const requestId = `traced-${index}`;
    const response = await requestAtInfo(
      new Request(`${TEST_ORIGIN}/test/http-error/traced`, {
        headers: { "x-request-id": requestId, ...(traceparent && { traceparent }) },
      }),
    );
    expect(response.headers.get("x-request-id")).toBe(requestId);
    await expect(response.json()).resolves.toMatchObject({ requestId });
    const records = lines.map((line) => JSON.parse(line));
    expect(records.map((record) => record.msg)).toStrictEqual([
      "Unexpected HTTP error",
      "Request completed",
    ]);
    expect(records[1]?.trace_id).toBe(records[0]?.trace_id);
    traceIds.push(records[0]?.trace_id);
  }
  expect(traceIds[0]).toBe(TRACE_ID);
  for (const traceId of traceIds.slice(1)) {
    expect(traceId).toMatch(/^[\da-f]{32}$/);
    expect(traceId).not.toBe(TRACE_ID);
  }
  expect(new Set(traceIds).size).toBe(traceparents.length);
});

it("writes one access line per request naming a procedure or route pattern, never the raw path", async () => {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email: `${crypto.randomUUID()}@example.test`, password, name: "Access line" },
  });
  const signedIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "192.0.2.233" },
    ),
  );
  expect(signedIn.status).toBe(200);
  const lines = captureLogs();
  const ip = { "x-real-ip": "203.0.113.57" };
  await createRpcClient(requestAtInfo, {
    ...ip,
    cookie: getSessionCookie(signedIn),
    "x-request-id": "access-rpc",
    traceparent: TRACEPARENT,
  }).account.me();
  await expect(
    createRpcClient(requestAtInfo, { ...ip, "x-request-id": "access-rpc-denied" }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const token = "access-private-token";
  const requests = [
    [`/api/auth/reset-password/${token}?callbackURL=%2Freset-password`, "access-auth"],
    [`/missing/${token}?token=${token}`, "access-missing"],
    ["/api/health", "access-health"],
  ] as const;
  expect(requests).toHaveLength(3);
  for (const [path, requestId] of requests) {
    await requestAtInfo(
      new Request(`${TEST_ORIGIN}${path}`, { headers: { ...ip, "x-request-id": requestId } }),
    );
  }
  const access = lines
    .map((line) => JSON.parse(line))
    .filter((record) => record.msg === "Request completed");
  const traced = { durationMs: expect.any(Number), ipPrefix: "203.0.113.0/24" };
  expect(access).toMatchObject([
    { requestId: "access-rpc" },
    { ...traced, requestId: "access-rpc-denied", method: "POST", route: "account.me", status: 401 },
    { ...traced, requestId: "access-auth", method: "GET", route: "/api/auth/*", status: 302 },
    { ...traced, requestId: "access-missing", method: "GET", route: "/*", status: 404 },
    { ...traced, requestId: "access-health", method: "GET", route: "/api/health", status: 200 },
  ]);
  expect(access[0]).toStrictEqual({
    timestamp: expect.any(String),
    level: "info",
    msg: "Request completed",
    requestId: "access-rpc",
    trace_id: TRACE_ID,
    service: "tenon-api",
    runtime: "node",
    environment: "test",
    version: "test",
    commit: "test",
    method: "POST",
    route: "account.me",
    status: 200,
    durationMs: expect.any(Number),
    userId: user.id,
    ipPrefix: "203.0.113.0/24",
  });
  for (const record of access.slice(1)) {
    expect(record).not.toHaveProperty("userId");
  }
  expect(lines.join("\n")).not.toContain(token);
});

it("logs an email sent for a request with that request's ID and trace ID", async () => {
  const emailRuntime = createTestRuntime({
    emailLog: createLogger({
      requestId: "email",
      level: "info",
      service: "tenon-api",
      runtime: "node",
    }),
  });
  try {
    const email = `${crypto.randomUUID()}@example.test`;
    await emailRuntime.auth.api.createUser({
      body: { email, password: crypto.randomUUID(), name: "Traced reset" },
    });
    const lines = captureLogs();
    const response = await emailRuntime.request(
      createAuthRequest(
        "/api/auth/request-password-reset",
        { email, redirectTo: "/reset-password" },
        { "x-real-ip": "192.0.2.234", "x-request-id": "traced-email", traceparent: TRACEPARENT },
      ),
    );
    expect(response.status).toBe(200);
    const messages = lines
      .map((line) => JSON.parse(line))
      .filter((record) => record.msg === "Email message");
    expect(messages).toMatchObject([{ requestId: "traced-email", trace_id: TRACE_ID }]);
  } finally {
    await emailRuntime.pool.end();
  }
});
