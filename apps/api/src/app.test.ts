import { DrizzleQueryError } from "drizzle-orm/errors";
import { DatabaseError } from "pg";
import { beforeAll, expect, it, vi } from "vitest";

import { createTestRuntime, TEST_ORIGIN } from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;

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

it("logs safe Drizzle cause metadata and the matched HTTP route without request secrets", async () => {
  const secret = "private-sentinel@example.test";
  const cause = new DatabaseError(secret, 0, "error");
  cause.code = "23505";
  cause.constraint = "users_email_unique";
  cause.detail = secret;
  const error = new DrizzleQueryError(`select '${secret}'`, [secret], cause);
  vi.spyOn(runtime.auth, "handler").mockRejectedValue(error);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/api/auth/reset-password/${secret}?token=${secret}`, {
      headers: { "x-request-id": "invalid/id", cookie: `session=${secret}` },
    }),
  );

  expect(response.status).toBe(500);
  await expect(response.json()).resolves.toStrictEqual({ error: "INTERNAL_SERVER_ERROR" });
  const requestId = response.headers.get("x-request-id");
  expect(requestId).not.toBe("invalid/id");
  expect(log).toHaveBeenCalledTimes(1);
  const line = log.mock.calls[0]?.[0];
  expect(typeof line).toBe("string");
  if (typeof line !== "string") {
    throw new Error("Expected a structured log");
  }
  expect(JSON.parse(line)).toStrictEqual({
    level: "error",
    msg: "Unexpected HTTP error",
    requestId,
    path: "/api/auth/*",
    errorName: "DrizzleQueryError",
    causeName: "DatabaseError",
    code: "23505",
    constraint: "users_email_unique",
  });
  expect(line).not.toContain(secret);
});
