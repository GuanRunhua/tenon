import { createServer } from "node:http";

import { afterEach, expect, it, vi } from "vite-plus/test";

import { loadConfig } from "#/infra/config/config.loader.ts";
import type { EmailMessage, EmailSendRecorder } from "#/infra/email/types/email.types.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";

import { createEmailSender } from "./email-sender.factory.ts";

const SOURCE = {
  DATABASE_URL: "postgresql://localhost/test",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_VERSION: "test",
  APP_COMMIT: "test",
  APP_ENV: "development",
};
const MESSAGE: EmailMessage = {
  templateKey: "auth.password-reset",
  templateContentHash: "a".repeat(64),
  locale: "en",
  to: "person@example.test",
  userId: "00000000-0000-7000-8000-000000000001",
  subject: "Private subject",
  html: "<a href='https://example.test/private-link'>Reset</a>",
  text: "Reset https://example.test/private-link",
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("logs text only with the triggering request and records the accepted delivery", async () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const finished: Parameters<EmailSendRecorder["finish"]>[] = [];
  const reservations: Parameters<EmailSendRecorder["begin"]>[] = [];
  const recorder: EmailSendRecorder = {
    ensureTemplateVersion: async () => false,
    begin: async (...arguments_) => {
      reservations.push(arguments_);
      return { status: "sending", id: "record-1" };
    },
    finish: async (...arguments_) => {
      finished.push(arguments_);
    },
  };
  const sendEmail = createEmailSender(
    loadConfig({ ...SOURCE, EMAIL_PROVIDER: "log" }),
    createLogger({ requestId: "base", level: "info", service: "tenon-api", runtime: "node" }),
    recorder,
  );
  if (!sendEmail) {
    throw new Error("Expected log delivery");
  }
  const result = await sendEmail(MESSAGE, { requestId: "request-1" });
  expect(result).toMatchObject({ status: "sent", recordId: "record-1" });
  expect(info).toHaveBeenCalledTimes(1);
  const line = info.mock.calls[0]?.[0];
  if (typeof line !== "string") {
    throw new Error("Expected a JSON log line");
  }
  expect(JSON.parse(line)).toStrictEqual({
    text: MESSAGE.text,
    timestamp: expect.any(String),
    service: "tenon-api",
    runtime: "node",
    level: "info",
    msg: "Email message",
    requestId: "request-1",
  });
  expect(reservations[0]?.[1]).toStrictEqual({
    idempotencyKey: expect.stringMatching(/^email\/[0-9a-f-]{36}$/),
    requestId: "request-1",
    throttle: [
      { withinSeconds: 60, limit: 1 },
      { withinSeconds: 3600, limit: 5 },
    ],
  });
  expect(finished).toStrictEqual([
    [
      "record-1",
      {
        status: "sent",
        failureKind: null,
        failureCode: null,
        attempts: 1,
        providerMessageId: reservations[0]?.[1].idempotencyKey,
      },
    ],
  ]);
});

it.each(["duplicate", "throttled"] as const)(
  "skips a %s reservation without provider delivery or finishing",
  async (reason) => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const finish = vi.fn<EmailSendRecorder["finish"]>(async () => {});
    const sendEmail = createEmailSender(
      loadConfig({ ...SOURCE, EMAIL_PROVIDER: "log" }),
      createLogger({ requestId: "base", level: "info", service: "tenon-api", runtime: "node" }),
      {
        ensureTemplateVersion: async () => false,
        begin: async () => ({ status: "skipped", reason }),
        finish,
      },
    );
    if (!sendEmail) {
      throw new Error("Expected log delivery");
    }
    await expect(sendEmail(MESSAGE, { requestId: "request-skip" })).resolves.toStrictEqual({
      status: "skipped",
      reason,
    });
    expect(finish).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(1);
    expect(String(info.mock.calls[0]?.[0])).toContain("Email send skipped");
  },
);

it("warns once when runtime registration fills a missing release version", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  const sendEmail = createEmailSender(
    loadConfig({ ...SOURCE, EMAIL_PROVIDER: "log" }),
    createLogger({ requestId: "base", level: "info", service: "tenon-api", runtime: "node" }),
    {
      ensureTemplateVersion: async () => true,
      begin: async () => ({ status: "sending", id: "record-1" }),
      finish: async () => {},
    },
  );
  if (!sendEmail) {
    throw new Error("Expected log delivery");
  }
  await sendEmail(MESSAGE, { requestId: "request-warning" });
  expect(warn).toHaveBeenCalledTimes(1);
  expect(String(warn.mock.calls[0]?.[0])).toContain("registered outside a release");
  expect(String(warn.mock.calls[0]?.[0])).toContain('"requestId":"request-warning"');
});

it("keeps one generated key across retries when the record insertion fails", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(String(request.headers["idempotency-key"]));
    response.writeHead(requests.length === 1 ? 500 : 200, { "content-type": "application/json" });
    response.end(
      JSON.stringify(
        requests.length === 1
          ? { name: "internal_server_error", statusCode: 500, message: "private provider message" }
          : { id: "provider-1" },
      ),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected a local provider");
  }
  vi.stubEnv("RESEND_BASE_URL", `http://127.0.0.1:${address.port}`);
  const finish = vi.fn<EmailSendRecorder["finish"]>(async () => {});
  const keys: string[] = [];
  const sendEmail = createEmailSender(
    loadConfig({
      ...SOURCE,
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_test",
      EMAIL_FROM: "sender@example.test",
    }),
    createLogger({ requestId: "base", level: "info", service: "tenon-api", runtime: "node" }),
    {
      ensureTemplateVersion: async () => false,
      begin: async (_message, options) => {
        keys.push(options.idempotencyKey);
        throw new Error(`SQL params: ${MESSAGE.to}`);
      },
      finish,
    },
  );
  if (!sendEmail) {
    throw new Error("Expected Resend delivery");
  }
  try {
    const result = await sendEmail(MESSAGE, { requestId: "request-no-record" });
    expect(result).toStrictEqual({ status: "sent", idempotencyKey: keys[0], recordId: null });
    expect(requests).toStrictEqual([keys[0], keys[0]]);
    expect(finish).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).not.toContain(MESSAGE.to);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((failure) => (failure ? reject(failure) : resolve())),
    );
  }
});

it("configures no provider when EMAIL_PROVIDER is unset", () => {
  expect(
    createEmailSender(
      loadConfig(SOURCE),
      createLogger({ requestId: "base", level: "info", service: "tenon-api", runtime: "node" }),
      {
        ensureTemplateVersion: async () => false,
        begin: async () => ({ status: "sending", id: "unused" }),
        finish: async () => {},
      },
    ),
  ).toBeUndefined();
});

it("records the provider code and logs HTTP status once without message data", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const server = createServer((_request, response) => {
    response.writeHead(400, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        name: "validation_error",
        statusCode: 400,
        message: `${MESSAGE.to} ${MESSAGE.text}`,
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected a local provider");
  }
  vi.stubEnv("RESEND_BASE_URL", `http://127.0.0.1:${address.port}`);
  vi.stubEnv("RESEND_DEBUG", "false");
  const finished: Parameters<EmailSendRecorder["finish"]>[] = [];
  const sendEmail = createEmailSender(
    loadConfig({
      ...SOURCE,
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_test",
      EMAIL_FROM: "sender@example.test",
    }),
    createLogger({ requestId: "base", level: "info", service: "tenon-api", runtime: "node" }),
    {
      ensureTemplateVersion: async () => false,
      begin: async () => ({ status: "sending", id: "record-1" }),
      finish: async (...arguments_) => {
        finished.push(arguments_);
      },
    },
  );
  if (!sendEmail) {
    throw new Error("Expected Resend delivery");
  }
  try {
    await expect(sendEmail(MESSAGE, { requestId: "request-failed" })).resolves.toMatchObject({
      status: "failed",
      kind: "rejected",
      recordId: "record-1",
    });
    expect(finished).toStrictEqual([
      [
        "record-1",
        {
          status: "failed",
          failureKind: "rejected",
          failureCode: "validation_error",
          attempts: 1,
          providerMessageId: null,
        },
      ],
    ]);
    expect(error).toHaveBeenCalledTimes(1);
    const line = error.mock.calls[0]?.[0];
    if (typeof line !== "string") {
      throw new Error("Expected a JSON log line");
    }
    expect(JSON.parse(line)).toMatchObject({
      msg: "Email delivery failed",
      status: 400,
      providerCode: "validation_error",
      attempts: 1,
      requestId: "request-failed",
    });
    expect(line).not.toContain(MESSAGE.to);
    expect(line).not.toContain(MESSAGE.subject);
    expect(line).not.toContain("private-link");
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((failure) => (failure ? reject(failure) : resolve())),
    );
  }
});

it.each(["ensure", "finish"] as const)(
  "preserves delivery when the %s record write fails",
  async (phase) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    const sendEmail = createEmailSender(
      loadConfig({ ...SOURCE, EMAIL_PROVIDER: "log" }),
      createLogger({ requestId: "base", level: "info", service: "tenon-api", runtime: "node" }),
      {
        ensureTemplateVersion: async () => {
          if (phase === "ensure") {
            throw new Error(MESSAGE.to);
          }
          return false;
        },
        begin: async () => ({ status: "sending", id: "record-1" }),
        finish: async () => {
          if (phase === "finish") {
            throw new Error(MESSAGE.to);
          }
        },
      },
    );
    if (!sendEmail) {
      throw new Error("Expected log delivery");
    }
    await expect(sendEmail(MESSAGE, { requestId: "request-record-error" })).resolves.toMatchObject({
      status: "sent",
      recordId: "record-1",
    });
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).not.toContain(MESSAGE.to);
  },
);
