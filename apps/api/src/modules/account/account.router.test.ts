import { eq } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vitest";

import { sessions, users } from "#infra/db/schema/auth.table.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

let signInIp = 1;

async function signIn(role: "admin" | "user" = "user") {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Node test", role },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": `192.0.2.${signInIp++}` },
    ),
  );
  expect(response.status).toBe(200);
  expect(response.headers.getSetCookie().some((cookie) => cookie.includes("HttpOnly"))).toBe(true);
  return { user, cookie: getSessionCookie(response) };
}

it("signs in a database-generated user and returns only the account contract fields", async () => {
  const { user, cookie } = await signIn();
  expect(user.id[14]).toBe("7");
  const getSession = vi.spyOn(runtime.auth.api, "getSession");
  const client = createRpcClient(runtime.request, { cookie });
  await expect(client.account.me()).resolves.toStrictEqual({
    id: user.id,
    email: user.email,
    name: user.name,
  });
  expect(getSession).toHaveBeenCalledTimes(1);
});

it("rejects account.me without a session", async () => {
  await expect(createRpcClient(runtime.request).account.me()).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
});

it("rejects the same previously valid cookie after signing out", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  await expect(client.account.me()).resolves.toStrictEqual({
    id: user.id,
    email: user.email,
    name: user.name,
  });

  const response = await runtime.request(createAuthRequest("/api/auth/sign-out", {}, { cookie }));
  expect(response.status).toBe(200);

  // Keep the original client and cookie to prove server-side revocation.
  await expect(client.account.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});

it("rejects unexpected input before returning account data", async () => {
  const { cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  // The invalid remote input must also remain invalid for typed consumers.
  // @ts-expect-error account.me takes no input
  await expect(client.account.me({ unexpected: true })).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
});

it("forwards a refreshed session cookie through the RPC response", async () => {
  const { user, cookie } = await signIn();
  await runtime.db
    .update(sessions)
    .set({ expiresAt: new Date(Date.now() + 86400000) })
    .where(eq(sessions.userId, user.id));
  let refreshed: string[] = [];
  const client = createRpcClient(
    async (request) => {
      const response = await runtime.request(request);
      refreshed = response.headers.getSetCookie();
      return response;
    },
    { cookie },
  );
  await client.account.me();
  expect(refreshed.some((value) => value.startsWith("better-auth.session_token="))).toBe(true);
});

it("returns a generic RPC error and logs its request id without auth data", async () => {
  const { cookie } = await signIn();
  const unavailable = createTestRuntime();
  await unavailable.pool.end();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const client = createRpcClient(unavailable.request, {
    cookie,
    "x-request-id": "unexpected-rpc-test",
  });
  await expect(client.account.me()).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error",
  });
  expect(log).toHaveBeenCalledWith(expect.stringContaining('"requestId":"unexpected-rpc-test"'));
  expect(JSON.stringify(log.mock.calls)).not.toContain(cookie);
});

it("diagnoses output validation failures without logging the invalid account data", async () => {
  const { user, cookie } = await signIn();
  const secret = `private-output-${crypto.randomUUID()}`;
  await runtime.db.update(users).set({ email: secret }).where(eq(users.id, user.id));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  await expect(
    createRpcClient(runtime.request, {
      cookie,
      "x-request-id": "output-validation-test",
    }).account.me(),
  ).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error",
  });

  expect(log).toHaveBeenCalledTimes(1);
  const line = log.mock.calls[0]?.[0];
  if (typeof line !== "string") {
    throw new Error("Expected a structured log");
  }
  expect(JSON.parse(line)).toStrictEqual({
    level: "error",
    msg: "Unexpected RPC error",
    requestId: "output-validation-test",
    path: "account.me",
    errorName: "ORPCError",
    causeName: "ValidationError",
  });
  expect(line).not.toContain(secret);
  expect(line).not.toContain(cookie);
});

it("rejects GET RPC requests and all admin authentication HTTP paths", async () => {
  const { cookie } = await signIn("admin");
  for (const path of ["/api/rpc", "/api/rpc/account/me"]) {
    const response = await runtime.request(new Request(`${TEST_ORIGIN}${path}`));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  }
  for (const path of [
    "/api/auth/admin",
    "/api/auth/admin/list-users",
    "/api/auth/admin/list-users/",
    "/api/auth//admin/list-users",
    "/api/auth/%61dmin/list-users",
  ]) {
    const response = await runtime.request(createAuthRequest(path, undefined, { cookie }));
    expect(response.status).toBe(404);
  }
  expect(
    (await runtime.request(createAuthRequest("/api/auth/admin/create-user", {}, { cookie })))
      .status,
  ).toBe(404);
});

it("keeps public sign-up disabled without inserting a user", async () => {
  const email = `${crypto.randomUUID()}@example.test`;
  const response = await runtime.request(
    createAuthRequest("/api/auth/sign-up/email", {
      email,
      password: crypto.randomUUID(),
      name: "Blocked",
    }),
  );
  expect(response.status).toBe(400);
  await expect(response.json()).resolves.toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
  expect(await runtime.db.query.users.findFirst({ where: { email } })).toBeUndefined();
});
