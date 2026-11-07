import { afterEach, expect, it, vi } from "vite-plus/test";

import type {
  EmailAttemptResult,
  EmailMessage,
  EmailProvider,
} from "#/infra/email/types/email.types.ts";

import { sendWithRetry } from "./send-with-retry.util.ts";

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

afterEach(() => vi.useRealTimers());

it("retries transient delivery with the same key and record after the prescribed delays", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const times: number[] = [];
  const keys: string[] = [];
  const records: (string | null)[] = [];
  const provider: EmailProvider = {
    idempotent: true,
    attempt: async (_message, options) => {
      times.push(Date.now());
      keys.push(options.idempotencyKey);
      records.push(options.recordId);
      return times.length < 3
        ? { ok: false, kind: "transient", providerCode: "internal_server_error", httpStatus: 500 }
        : { ok: true, providerMessageId: "provider-1" };
    },
  };
  const sending = sendWithRetry(provider, MESSAGE, {
    idempotencyKey: "email/logical",
    recordId: "record-1",
  });
  await vi.runAllTimersAsync();
  await expect(sending).resolves.toStrictEqual({
    result: { ok: true, providerMessageId: "provider-1" },
    attempts: 3,
  });
  expect(times).toStrictEqual([0, 1_000, 4_000]);
  expect(keys).toStrictEqual(["email/logical", "email/logical", "email/logical"]);
  expect(records).toStrictEqual(["record-1", "record-1", "record-1"]);
});

it("retries only transient and rate-limited failures", async () => {
  vi.useFakeTimers();
  const cases = [
    {
      result: {
        ok: false,
        kind: "transient",
        providerCode: "internal_server_error",
        httpStatus: 500,
      },
      attempts: 3,
    },
    {
      result: {
        ok: false,
        kind: "rate-limited",
        providerCode: "rate_limit_exceeded",
        httpStatus: 429,
        retryAfterMs: 2_000,
      },
      attempts: 3,
    },
    {
      result: { ok: false, kind: "quota", providerCode: "daily_quota_exceeded", httpStatus: 429 },
      attempts: 1,
    },
    {
      result: { ok: false, kind: "rejected", providerCode: "validation_error", httpStatus: 400 },
      attempts: 1,
    },
  ] satisfies { result: EmailAttemptResult; attempts: number }[];
  expect(cases).toHaveLength(4);
  for (const entry of cases) {
    vi.setSystemTime(0);
    const attempt = vi.fn<EmailProvider["attempt"]>(async () => entry.result);
    const sending = sendWithRetry({ idempotent: true, attempt }, MESSAGE, {
      idempotencyKey: "email/logical",
      recordId: null,
    });
    await vi.runAllTimersAsync();
    await expect(sending).resolves.toStrictEqual({
      result: entry.result,
      attempts: entry.attempts,
    });
    expect(attempt).toHaveBeenCalledTimes(entry.attempts);
  }
});

it("aborts each attempt and shortens the last timeout to the 25-second budget", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const abortedAt: number[] = [];
  const provider: EmailProvider = {
    idempotent: true,
    attempt: (_message, options) =>
      new Promise((resolve) => {
        options.signal.addEventListener(
          "abort",
          () => {
            abortedAt.push(Date.now());
            resolve({ ok: false, kind: "transient", providerCode: "application_error" });
          },
          { once: true },
        );
      }),
  };
  const sending = sendWithRetry(provider, MESSAGE, {
    idempotencyKey: "email/logical",
    recordId: null,
  });
  await vi.runAllTimersAsync();
  await expect(sending).resolves.toStrictEqual({
    result: { ok: false, kind: "transient", providerCode: "application_error" },
    attempts: 3,
  });
  expect(abortedAt).toStrictEqual([8_000, 17_000, 25_000]);
  expect(Date.now()).toBe(25_000);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["network", "timeout"] as const)(
  "does not retry a non-idempotent %s failure",
  async (failure) => {
    vi.useFakeTimers();
    const attempt = vi.fn<EmailProvider["attempt"]>((_message, options) => {
      if (failure === "network") {
        return Promise.resolve({ ok: false, kind: "transient", providerCode: "application_error" });
      }
      return new Promise((resolve) =>
        options.signal.addEventListener(
          "abort",
          () => resolve({ ok: false, kind: "transient", providerCode: "application_error" }),
          { once: true },
        ),
      );
    });
    const sending = sendWithRetry({ idempotent: false, attempt }, MESSAGE, {
      idempotencyKey: "email/logical",
      recordId: null,
    });
    await vi.runAllTimersAsync();
    await expect(sending).resolves.toMatchObject({
      result: { ok: false, kind: "transient" },
      attempts: 1,
    });
    expect(attempt).toHaveBeenCalledTimes(1);
  },
);

it("uses a provider delay only when another attempt fits the budget", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const attempt = vi.fn<EmailProvider["attempt"]>(async () => ({
    ok: false,
    kind: "rate-limited",
    retryAfterMs: 30_000,
  }));
  const sending = sendWithRetry({ idempotent: true, attempt }, MESSAGE, {
    idempotencyKey: "email/logical",
    recordId: null,
  });
  await vi.runAllTimersAsync();
  await expect(sending).resolves.toStrictEqual({
    result: { ok: false, kind: "rate-limited", retryAfterMs: 30_000 },
    attempts: 1,
  });
  expect(attempt).toHaveBeenCalledTimes(1);
  expect(Date.now()).toBe(0);
});

it("starts no new attempt when a backoff wakes after the deadline", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const attempt = vi.fn<EmailProvider["attempt"]>(async () => ({
    ok: false,
    kind: "transient",
    providerCode: "application_error",
  }));
  const sending = sendWithRetry({ idempotent: true, attempt }, MESSAGE, {
    idempotencyKey: "email/logical",
    recordId: null,
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(attempt).toHaveBeenCalledTimes(1);
  vi.setSystemTime(30_000);
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(sending).resolves.toStrictEqual({
    result: { ok: false, kind: "transient", providerCode: "application_error" },
    attempts: 1,
  });
  expect(attempt).toHaveBeenCalledTimes(1);
});
