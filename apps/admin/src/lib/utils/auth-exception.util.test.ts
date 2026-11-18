import { createAuthClient } from "better-auth/client";
import { expect, it, vi } from "vite-plus/test";

import { TenonRemoteException } from "@tenon/exceptions";

import {
  AUTH_FETCH_OPTIONS,
  createAuthFailureRecorder,
  toAuthException,
} from "./auth-exception.util.ts";

it("normalizes native auth failures with the response id of that exact concurrent call", async () => {
  const client = createAuthClient({ baseURL: "http://localhost:16000" });
  const fetch = vi.spyOn(globalThis, "fetch");
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  fetch.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const one = client.signIn.email(
    { email: "one@example.test", password: "password" },
    AUTH_FETCH_OPTIONS,
  );
  const two = client.signIn.email(
    { email: "two@example.test", password: "password" },
    AUTH_FETCH_OPTIONS,
  );
  second.resolve(
    Response.json(
      { code: "ACCOUNT_DISABLED", message: "private" },
      { status: 403, headers: { "x-request-id": "auth-two" } },
    ),
  );
  first.resolve(
    Response.json(
      { code: "INVALID_EMAIL_OR_PASSWORD", message: "private" },
      { status: 401, headers: { "x-request-id": "auth-one" } },
    ),
  );
  await Promise.all([
    expect(one).rejects.toMatchObject({
      code: "INVALID_EMAIL_OR_PASSWORD",
      codeNumber: 12001,
      requestId: "auth-one",
    }),
    expect(two).rejects.toMatchObject({
      code: "ACCOUNT_DISABLED",
      codeNumber: 11001,
      requestId: "auth-two",
    }),
  ]);
  fetch.mockResolvedValueOnce(
    new Response(null, { status: 500, headers: { "x-request-id": "auth-native-500" } }),
  );
  await expect(
    client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
  ).rejects.toBeInstanceOf(TenonRemoteException);
});

it("uses the server retry delay without retrying, and ignores invalid delay metadata", async () => {
  const client = createAuthClient({ baseURL: "http://localhost:16000" });
  const fetch = vi.spyOn(globalThis, "fetch");
  fetch.mockResolvedValueOnce(
    Response.json(
      { code: "UNKNOWN_LIMIT", message: "private" },
      { status: 429, headers: { "x-request-id": "rate-id", "x-retry-after": "17" } },
    ),
  );
  await expect(
    client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
  ).rejects.toMatchObject({
    code: "TOO_MANY_REQUESTS",
    codeNumber: 12004,
    requestId: "rate-id",
    data: { retryAfterSeconds: 17 },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockResolvedValueOnce(
    Response.json(
      { code: "UNKNOWN_LIMIT" },
      { status: 429, headers: { "retry-after": "invalid" } },
    ),
  );
  await expect(
    client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
  ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", data: undefined });
});

it("maps the remaining native codes and leaves missing request ids absent from feedback", () => {
  const cases = [
    { code: "INVALID_TOKEN", status: 400, expected: { code: "INVALID_TOKEN", codeNumber: 12002 } },
    {
      code: "RESET_PASSWORD_DISABLED",
      status: 400,
      expected: { code: "RESET_PASSWORD_DISABLED", codeNumber: 12003 },
    },
    {
      code: "FUTURE_NATIVE_CODE",
      status: 500,
      expected: { code: "INTERNAL_SERVER_ERROR", codeNumber: 10007 },
    },
    { code: "ANY", status: 502, expected: { kind: "communication", reason: "gateway" } },
  ];
  expect(cases).toHaveLength(4);
  for (const { code, status, expected } of cases) {
    const error = toAuthException(
      { code, message: "private diagnostic" },
      new Response(null, { status }),
    );
    expect(error).toMatchObject(expected);
    expect(error.message).not.toContain("private diagnostic");
    expect("requestId" in error ? error.requestId : undefined).toBeUndefined();
  }
});

it("normalizes interrupted native auth response streams at the fetch boundary", async () => {
  const client = createAuthClient({ baseURL: "http://localhost:16000" });
  const fetch = vi.spyOn(globalThis, "fetch");
  const failures = [
    { cause: new DOMException("cancelled while reading", "AbortError"), reason: "cancelled" },
    { cause: new DOMException("timed out while reading", "TimeoutError"), reason: "timeout" },
    { cause: new TypeError("connection ended while reading"), reason: "network" },
  ];
  expect(failures).toHaveLength(3);
  for (const { cause, reason } of failures) {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"code":'));
      },
      pull(controller) {
        controller.error(cause);
      },
    });
    fetch.mockResolvedValueOnce(
      new Response(body, { status: 401, headers: { "content-type": "application/json" } }),
    );
    await expect(
      client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
    ).rejects.toMatchObject({ kind: "communication", reason, cause });
  }
});

it("reads each Auth response once, without cloning it", async () => {
  const client = createAuthClient({ baseURL: "http://localhost:16000" });
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ token: "session-token" }));
  const clone = vi.spyOn(Response.prototype, "clone");
  await expect(
    client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
  ).resolves.toStrictEqual({ token: "session-token" });
  expect(clone).not.toHaveBeenCalled();
});

it("treats a nonempty non-JSON error page as a malformed response, not as a server error", async () => {
  const client = createAuthClient({ baseURL: "http://localhost:16000" });
  const fetch = vi.spyOn(globalThis, "fetch");
  const pages = [
    new Response("<html>blocked</html>", { status: 403, headers: { "content-type": "text/html" } }),
    new Response("{broken", { status: 413, headers: { "content-type": "application/json" } }),
  ];
  expect(pages).toHaveLength(2);
  for (const page of pages) {
    fetch.mockResolvedValueOnce(page);
    await expect(
      client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
    ).rejects.toMatchObject({ kind: "communication", reason: "malformed" });
  }
});

it("rejects nonempty invalid successful response formats before Auth reports success", async () => {
  const client = createAuthClient({ baseURL: "http://localhost:16000" });
  const fetch = vi.spyOn(globalThis, "fetch");
  const invalid = [
    new Response("<html>proxy page</html>", { headers: { "content-type": "text/html" } }),
    new Response("{broken", { headers: { "content-type": "application/json" } }),
  ];
  expect(invalid).toHaveLength(2);
  for (const response of invalid) {
    fetch.mockResolvedValueOnce(response);
    await expect(
      client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
    ).rejects.toMatchObject({ kind: "communication", reason: "malformed" });
  }
  const valid = [new Response(null), Response.json({ unexpected: true }), Response.json([])];
  expect(valid).toHaveLength(3);
  for (const response of valid) {
    fetch.mockResolvedValueOnce(response.clone());
    const nativeResult = await client.signIn.email(
      { email: "one@example.test", password: "password" },
      { throw: true, retry: 0, customFetchImpl: globalThis.fetch },
    );
    fetch.mockResolvedValueOnce(response.clone());
    await expect(
      client.signIn.email({ email: "one@example.test", password: "password" }, AUTH_FETCH_OPTIONS),
    ).resolves.toStrictEqual(nativeResult);
  }
});

it("preserves every two-factor error identity, including the account lock's 429", () => {
  const codes = [
    ["INVALID_CODE", 12006],
    ["INVALID_BACKUP_CODE", 12007],
    ["TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE", 12008],
    ["INVALID_TWO_FACTOR_COOKIE", 12009],
    ["OTP_HAS_EXPIRED", 12010],
    ["TOTP_ALREADY_ENABLED", 12011],
    ["TWO_FACTOR_NOT_ENABLED", 12012],
    ["OTP_NOT_CONFIGURED", 12013],
    ["OTP_NOT_ENABLED", 12014],
    ["TOTP_NOT_ENABLED", 12015],
    ["TOTP_NOT_CONFIGURED", 12016],
    ["BACKUP_CODES_NOT_ENABLED", 12017],
    ["ACCOUNT_TEMPORARILY_LOCKED", 12018],
  ] as const;
  expect(codes).toHaveLength(13);
  for (const [code, codeNumber] of codes) {
    const status = code === "ACCOUNT_TEMPORARILY_LOCKED" ? 429 : 400;
    expect(
      toAuthException({ code, message: "private native text" }, new Response(null, { status })),
    ).toMatchObject({ code, codeNumber });
  }
});

it("preserves every passkey error identity the native endpoints return", () => {
  const codes = [
    ["PASSKEY_CONFIRMATION_REQUIRED", 12019, 403],
    ["PASSKEY_NOT_FOUND", 12020, 401],
    ["AUTHENTICATION_FAILED", 12021, 401],
    ["CHALLENGE_NOT_FOUND", 12022, 400],
  ] as const;
  expect(codes).toHaveLength(4);
  for (const [code, codeNumber, status] of codes) {
    expect(
      toAuthException({ code, message: "private native text" }, new Response(null, { status })),
    ).toMatchObject({ code, codeNumber });
  }
});

it("records each passkey call's own rejection, or the transport failure the client would hide", async () => {
  const client = createAuthClient({ baseURL: "http://localhost:16000" });
  const fetch = vi.spyOn(globalThis, "fetch");
  const rejected = createAuthFailureRecorder();
  fetch.mockResolvedValueOnce(
    Response.json(
      { code: "PASSKEY_NOT_FOUND", message: "private" },
      { status: 401, headers: { "x-request-id": "passkey-one" } },
    ),
  );
  const result = await client.$fetch("/passkey/verify-authentication", {
    ...rejected.fetchOptions,
    method: "POST",
    body: {},
    throw: false,
  });
  expect(result).toMatchObject({ data: null, error: { status: 401 } });
  expect(rejected.getFailure()).toMatchObject({
    code: "PASSKEY_NOT_FOUND",
    codeNumber: 12020,
    requestId: "passkey-one",
  });
  const lost = createAuthFailureRecorder();
  fetch.mockRejectedValueOnce(new TypeError("connection lost"));
  await expect(
    client.$fetch("/passkey/verify-authentication", {
      ...lost.fetchOptions,
      method: "POST",
      body: {},
      throw: false,
    }),
  ).rejects.toMatchObject({ kind: "communication", reason: "network" });
  expect(lost.getFailure()).toMatchObject({ kind: "communication", reason: "network" });
  expect(createAuthFailureRecorder().getFailure()).toBeUndefined();
});
