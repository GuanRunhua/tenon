import { createServer } from "node:http";
import type { IncomingHttpHeaders } from "node:http";

import { Resend } from "resend";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";

import type { EmailMessage } from "#/infra/email/types/email.types.ts";

import { createResendEmailProvider } from "./resend.provider.ts";

const MESSAGE: EmailMessage = {
  templateKey: "auth.password-reset",
  templateContentHash: "a".repeat(64),
  locale: "en",
  to: "person@example.test",
  userId: "00000000-0000-7000-8000-000000000001",
  subject: "Reset password",
  html: "<a href='https://example.test/reset'>Reset</a>",
  text: "Reset https://example.test/reset",
};
const requests: { headers: IncomingHttpHeaders; body: unknown }[] = [];
let response: { status: number; body: unknown; headers: Record<string, string> };
const server = createServer((request, reply) => {
  const chunks: string[] = [];
  request.on("data", (chunk: unknown) => {
    chunks.push(String(chunk));
  });
  request.on("end", () => {
    const body: unknown = JSON.parse(chunks.join(""));
    requests.push({ headers: request.headers, body });
    reply.writeHead(response.status, { "content-type": "application/json", ...response.headers });
    reply.end(JSON.stringify(response.body));
  });
});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return () =>
    new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
});

beforeEach(() => {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected the local Resend boundary server");
  }
  vi.stubEnv("RESEND_BASE_URL", `http://127.0.0.1:${address.port}`);
  vi.stubEnv("RESEND_DEBUG", "false");
  requests.length = 0;
  response = { status: 200, body: { id: "provider-1" }, headers: {} };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
afterAll(() => server.closeAllConnections());

it("sends rendered content, stable idempotency key and the record tag through the real SDK", async () => {
  const provider = createResendEmailProvider({
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "Tenon <sender@example.test>",
  });
  const controller = new AbortController();
  await expect(
    provider.attempt(MESSAGE, {
      signal: controller.signal,
      idempotencyKey: "email/logical",
      emailMessageId: "00000000-0000-7000-8000-000000000002",
    }),
  ).resolves.toStrictEqual({ ok: true, providerMessageId: "provider-1" });
  expect(requests).toHaveLength(1);
  expect(requests[0]?.headers["idempotency-key"]).toBe("email/logical");
  expect(requests[0]?.body).toStrictEqual({
    from: "Tenon <sender@example.test>",
    to: MESSAGE.to,
    subject: MESSAGE.subject,
    html: MESSAGE.html,
    text: MESSAGE.text,
    tags: [{ name: "email_message_id", value: "00000000-0000-7000-8000-000000000002" }],
  });
});

it("maps real Resend error names without retaining their private messages", async () => {
  const samples = [
    { statusCode: 500, name: "internal_server_error", kind: "transient" },
    { statusCode: 502, name: "application_error", kind: "transient" },
    { statusCode: 409, name: "concurrent_idempotent_requests", kind: "transient" },
    { statusCode: 429, name: "daily_quota_exceeded", kind: "quota" },
    { statusCode: 429, name: "monthly_quota_exceeded", kind: "quota" },
    { statusCode: 429, name: "rate_limit_exceeded", kind: "rate-limited" },
    { statusCode: 409, name: "invalid_idempotent_request", kind: "rejected" },
    { statusCode: 400, name: "validation_error", kind: "rejected" },
  ];
  expect(samples).toHaveLength(8);
  const provider = createResendEmailProvider({
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "sender@example.test",
  });
  for (const sample of samples) {
    response = {
      status: sample.statusCode,
      body: {
        name: sample.name,
        statusCode: sample.statusCode,
        message: `${MESSAGE.to} private provider rejection`,
      },
      headers: {},
    };
    await expect(
      provider.attempt(MESSAGE, {
        signal: new AbortController().signal,
        idempotencyKey: "email/logical",
        emailMessageId: null,
      }),
    ).resolves.toStrictEqual({
      ok: false,
      kind: sample.kind,
      providerCode: sample.name,
      httpStatus: sample.statusCode,
    });
  }
});

it.each(["retry-after", "ratelimit-reset"])(
  "reads the %s delay from SDK response headers",
  async (header) => {
    response = {
      status: 429,
      body: { name: "rate_limit_exceeded", statusCode: 429, message: "Too many requests" },
      headers: { [header]: "2" },
    };
    const provider = createResendEmailProvider({
      RESEND_API_KEY: "re_test",
      EMAIL_FROM: "sender@example.test",
    });
    await expect(
      provider.attempt(MESSAGE, {
        signal: new AbortController().signal,
        idempotencyKey: "email/logical",
        emailMessageId: null,
      }),
    ).resolves.toStrictEqual({
      ok: false,
      kind: "rate-limited",
      providerCode: "rate_limit_exceeded",
      httpStatus: 429,
      retryAfterMs: 2_000,
    });
  },
);

it("omits the provider tag when recording failed", async () => {
  const provider = createResendEmailProvider({
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "sender@example.test",
  });
  await expect(
    provider.attempt(MESSAGE, {
      signal: new AbortController().signal,
      idempotencyKey: "email/logical",
      emailMessageId: null,
    }),
  ).resolves.toStrictEqual({ ok: true, providerMessageId: "provider-1" });
  expect(requests[0]?.body).not.toHaveProperty("tags");
});

it("normalizes network errors, aborts, SDK throws and malformed success responses", async () => {
  const options = {
    signal: new AbortController().signal,
    idempotencyKey: "email/logical",
    emailMessageId: null,
  };
  const provider = createResendEmailProvider({
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "sender@example.test",
  });
  const controller = new AbortController();
  controller.abort();
  await expect(
    provider.attempt(MESSAGE, { ...options, signal: controller.signal }),
  ).resolves.toStrictEqual({ ok: false, kind: "transient", providerCode: "application_error" });
  response.body = { id: 123 };
  await expect(provider.attempt(MESSAGE, options)).resolves.toStrictEqual({
    ok: false,
    kind: "transient",
    providerCode: "application_error",
  });
  vi.spyOn(Resend.prototype, "post").mockRejectedValueOnce(new Error("Private SDK message"));
  await expect(provider.attempt(MESSAGE, options)).resolves.toStrictEqual({
    ok: false,
    kind: "transient",
    providerCode: "application_error",
  });
  vi.restoreAllMocks();
  vi.stubEnv("RESEND_BASE_URL", "http://127.0.0.1:1");
  await expect(
    createResendEmailProvider({
      RESEND_API_KEY: "re_test",
      EMAIL_FROM: "sender@example.test",
    }).attempt(MESSAGE, options),
  ).resolves.toStrictEqual({ ok: false, kind: "transient", providerCode: "application_error" });
});
