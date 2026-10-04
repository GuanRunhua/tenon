import { APIError, betterAuth } from "better-auth";
import { beforeAll, expect, it, vi } from "vite-plus/test";
import type { Mock } from "vite-plus/test";

import { app } from "#/app.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import {
  AUTH_RESPONSE_CASES,
  createAuthObservationFixture,
  readAuthResponse,
} from "#test/auth-observation.ts";
import { createAuthRequest, createRpcClient, createTestRuntime } from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;
beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("preserves the native status, body, headers, cookies and redirects for every response case", async () => {
  const fixture = createAuthObservationFixture(runtime.auth);
  // The baseline only supplies native responses; without onAPIError its library logger would print
  // a fallback line that production never reaches.
  const baseline = betterAuth({
    ...fixture.options,
    onAPIError: undefined,
    logger: { disabled: true },
  });
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const bodies = new Map<string, string>();
  expect(AUTH_RESPONSE_CASES).toHaveLength(8);
  for (const [scenario, status] of AUTH_RESPONSE_CASES) {
    const request = createAuthRequest(`/api/auth/observation/${scenario}`, undefined, {
      "x-request-id": `native-${scenario}`,
    });
    const before = await readAuthResponse(await baseline.handler(request.clone()));
    const response = await app.fetch(request, { ...runtime, auth: fixture });
    expect(response.headers.get("x-request-id")).toBe(`native-${scenario}`);
    const after = await readAuthResponse(response);
    expect(before.status).toBe(status);
    expect(after).toStrictEqual(before);
    bodies.set(scenario, after.body);
  }
  expect(bodies.get("unexpected")).toBe("");
  expect(bodies.get("redirect")).toBe("");
  expect(output).toHaveBeenCalledTimes(4);
});

it("records each concurrent raw error and cause once with its own request context", async () => {
  const { tryGetContext } = await import("hono/context-storage");
  const observed: { error: Error; requestId: string; log: Mock<Logger["error"]> }[] = [];
  const fixture = createAuthObservationFixture(runtime.auth, (error) => {
    if (!(error instanceof Error)) {
      throw new Error("Expected original Error");
    }
    const context = tryGetContext<{ Variables: { log: Logger; requestId: string } }>();
    if (!context) {
      throw new Error("Expected request-local Hono context");
    }
    observed.push({
      error,
      requestId: context.get("requestId"),
      log: vi.spyOn(context.get("log"), "error"),
    });
  });
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const requestIds = Array.from({ length: 12 }, (_, i) => `auth-concurrent-${i}`);
  await Promise.all(
    requestIds.map(async (requestId, index) => {
      const scenario = index % 2 === 0 ? "unexpected" : "callback-error";
      const response = await app.fetch(
        createAuthRequest(`/api/auth/observation/${scenario}`, undefined, {
          "x-request-id": requestId,
        }),
        { ...runtime, auth: fixture },
      );
      expect(response.status).toBe(500);
      const body = await response.text();
      expect(body ? JSON.parse(body) : null).toStrictEqual(
        scenario === "unexpected"
          ? null
          : {
              code: "FIXTURE_INTERNAL",
              message: `fixture-api-${requestId}`,
            },
      );
      expect(response.headers.get("x-request-id")).toBe(requestId);
    }),
  );
  expect(observed).toHaveLength(12);
  expect(output).toHaveBeenCalledTimes(12);
  for (const { error, requestId, log } of observed) {
    expect(log).toHaveBeenCalledTimes(1);
    const loggedError: unknown = log.mock.calls[0]?.[1]?.error;
    expect(loggedError).toBe(error);
    if (!(loggedError instanceof Error)) {
      throw new Error("Expected original logged error");
    }
    expect(loggedError.cause).toBe(error.cause);
    const matching = output.mock.calls.filter(
      ([line]) => typeof line === "string" && line.includes(`"requestId":"${requestId}"`),
    );
    expect(matching).toHaveLength(1);
    const line = matching[0]?.[0];
    if (typeof line !== "string") {
      throw new Error("Expected JSON log");
    }
    expect(JSON.parse(line)).toMatchObject({
      requestId,
      path: "/api/auth/*",
      phase: error instanceof APIError ? "auth.callback" : "auth.handler",
      error: {
        message:
          error instanceof APIError ? `fixture-api-${requestId}` : `fixture-error-${requestId}`,
        causes: [
          { type: "Error", message: `fixture-cause-${requestId}`, stack: expect.any(String) },
        ],
      },
    });
  }
});

it("logs callback APIErrors once, reports preconverted failures without fake errors, and leaves expected responses quiet", async () => {
  const fixture = createAuthObservationFixture(runtime.auth);
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const cases = [
    ["callback-error", "auth.callback"],
    ["endpoint-error", "auth.response"],
    ["bad-request", undefined],
    ["forbidden", undefined],
    ["rate-limit", undefined],
    ["cookie", undefined],
    ["redirect", undefined],
  ] as const;
  expect(cases).toHaveLength(7);
  for (const [scenario, phase] of cases) {
    output.mockClear();
    const requestId = `auth-phase-${scenario}`;
    await app.fetch(
      createAuthRequest(`/api/auth/observation/${scenario}`, undefined, {
        "x-request-id": requestId,
      }),
      { ...runtime, auth: fixture },
    );
    expect(output).toHaveBeenCalledTimes(phase ? 1 : 0);
    if (!phase) {
      continue;
    }
    const call = output.mock.calls[0];
    expect(call).toHaveLength(1);
    const line = call?.[0];
    if (typeof line !== "string") {
      throw new Error("Expected correlated JSON log");
    }
    const record = JSON.parse(line);
    expect(record).toMatchObject({ requestId, path: "/api/auth/*", phase });
    expect(record).toMatchObject(
      phase === "auth.response"
        ? { status: 500 }
        : {
            error: {
              message: `fixture-api-${requestId}`,
              causes: [{ message: `fixture-cause-${requestId}` }],
            },
          },
    );
    expect(Object.hasOwn(record, "error")).toBe(phase === "auth.callback");
  }
});

it("owns initialization and onRequest failures while keeping direct API failures with their caller", async () => {
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const fixture = createAuthObservationFixture(runtime.auth);
  const cause = new Error("initialization cause");
  const failure = new Error("auth initialization failed", { cause });
  const broken = betterAuth({
    ...runtime.auth.options,
    plugins: [
      ...runtime.auth.options.plugins,
      {
        id: "initialization-failure",
        // Reject before endpoint dispatch, using the same error object for diagnostic assertions.
        init() {
          throw failure;
        },
      },
    ],
  });
  const cases = [
    [broken, "cookie"],
    [fixture, "on-request"],
  ] as const;
  expect(cases).toHaveLength(2);
  for (const [auth, scenario] of cases) {
    output.mockClear();
    const response = await app.fetch(
      createAuthRequest(`/api/auth/observation/${scenario}`, undefined, {
        "x-request-id": "invalid/id",
      }),
      { ...runtime, auth },
    );
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("");
    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(/^[\da-f-]{36}$/);
    expect(output).toHaveBeenCalledTimes(1);
    const line = output.mock.calls[0]?.[0];
    if (typeof line !== "string") {
      throw new Error("Expected HTTP diagnostic");
    }
    expect(JSON.parse(line)).toMatchObject({
      requestId,
      phase: "auth.handler",
      error: {
        message: scenario === "cookie" ? "auth initialization failed" : "fixture-error-invalid/id",
      },
    });
  }
  output.mockClear();
  await expect(fixture.api.observation({ params: { scenario: "unexpected" } })).rejects.toThrow(
    "fixture-error-fixture",
  );
  expect(output).not.toHaveBeenCalled();
  expect(() => runtime.auth.options.onAPIError.onError(failure)).toThrow(failure);
  expect(output).not.toHaveBeenCalled();
});

it("puts errors that Better Auth only logs into the single record of their request", async () => {
  const fixture = createAuthObservationFixture(runtime.auth);
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const cases = [
    ["library-error", 500, "auth.response"],
    ["library-handled", 200, "auth.library"],
    ["library-message", 400, undefined],
  ] as const;
  expect(cases).toHaveLength(3);
  for (const [scenario, status, phase] of cases) {
    output.mockClear();
    const requestId = `auth-library-${scenario}`;
    const response = await app.fetch(
      createAuthRequest(`/api/auth/observation/${scenario}`, undefined, {
        "x-request-id": requestId,
      }),
      { ...runtime, auth: fixture },
    );
    expect(response.status).toBe(status);
    expect(output).toHaveBeenCalledTimes(phase ? 1 : 0);
    if (!phase) {
      continue;
    }
    const line = output.mock.calls[0]?.[0];
    if (typeof line !== "string") {
      throw new Error("Expected correlated JSON log");
    }
    expect(JSON.parse(line)).toMatchObject({
      requestId,
      phase,
      libraryError: {
        type: "Error",
        message: `fixture-error-${requestId}`,
        stack: expect.any(String),
        causes: [{ message: `fixture-cause-${requestId}` }],
      },
    });
  }
});

it("puts a library-logged session failure into the RPC request's single record", async () => {
  const fixture = createAuthObservationFixture(runtime.auth);
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const client = createRpcClient(
    async (request) => await app.fetch(request, { ...runtime, auth: fixture }),
    {
      "x-request-id": "rpc-library-error",
      "x-fixture-scenario": "library-error",
    },
  );
  await expect(client.account.me()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  expect(output).toHaveBeenCalledOnce();
  const line = output.mock.calls[0]?.[0];
  if (typeof line !== "string") {
    throw new Error("Expected correlated JSON log");
  }
  expect(JSON.parse(line)).toMatchObject({
    requestId: "rpc-library-error",
    msg: "Unexpected RPC error",
    operation: "account.me",
    libraryError: {
      message: "fixture-error-fixture",
      causes: [{ message: "fixture-cause-fixture" }],
    },
  });
});

it("treats every Better Auth APIError, including its base class, as an expected native response", async () => {
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  // better-call's own APIError is not the better-auth subclass; isAPIError recognizes it by name.
  const baseError = Object.assign(new Error("Invalid body"), {
    name: "APIError",
    statusCode: 400,
  });
  expect(() => runtime.auth.options.onAPIError.onError(baseError)).not.toThrow();
  const response = await app.fetch(
    createAuthRequest("/api/auth/sign-in/email", { email: 1 }, { "x-request-id": "auth-invalid" }),
    runtime,
  );
  expect(response.status).toBe(400);
  expect(output).not.toHaveBeenCalled();
});
