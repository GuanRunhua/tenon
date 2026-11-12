import { DrizzleQueryError } from "drizzle-orm/errors";
import { DatabaseError } from "pg";
import { beforeAll, expect, it, vi } from "vite-plus/test";

import { createEmailMessage } from "#test/email-message.ts";
import {
  createResendEvent,
  RESEND_WEBHOOK_SECRET,
  signResendWebhook,
} from "#test/resend-webhook.ts";
import { createTestRuntime, TEST_ORIGIN } from "#test/runtime.ts";

import { app } from "./app.ts";
import { createResendWebhookReader } from "./infra/email/factories/resend-webhook-reader.factory.ts";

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

it("logs original Drizzle diagnostics once while keeping request metadata and response private", async () => {
  const secret = "private-sentinel@example.test";
  const cause = new DatabaseError(secret, 0, "error");
  cause.code = "23505";
  cause.constraint = "users_email_unique";
  cause.detail = secret;
  const error = new DrizzleQueryError(`select '${secret}'`, [secret], cause);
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
        { type: "DrizzleQueryError", message: error.message, stack: error.stack },
        { type: "DatabaseError", message: secret, stack: cause.stack },
      ],
    },
  });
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
