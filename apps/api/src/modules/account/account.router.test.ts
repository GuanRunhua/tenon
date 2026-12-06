import { eq } from "drizzle-orm";
import { beforeAll, expect, inject, it, vi } from "vite-plus/test";

import { userPreferences } from "#/infra/db/schema/account.table.ts";
import { accounts, passkeys, sessions, users } from "#/infra/db/schema/auth.table.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { orpcContract } from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

let signInIp = 1;

function requestSignIn(email: string, password: string) {
  return runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": `192.0.2.${signInIp++}` },
    ),
  );
}

// Each account-flow test receives its own real authentication user and session cookie.
async function signIn({
  role = "user",
  isPasswordSetupRequired = false,
  isSuperAdmin = false,
}: { role?: "admin" | "user"; isPasswordSetupRequired?: boolean; isSuperAdmin?: boolean } = {}) {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email,
      password,
      name: "Node test",
      role,
      data: { isPasswordSetupRequired, isSuperAdmin },
    },
  });
  const response = await requestSignIn(email, password);
  expect(response.status).toBe(200);
  expect(response.headers.getSetCookie().some((cookie) => cookie.includes("HttpOnly"))).toBe(true);
  return { user, email, password, cookie: getSessionCookie(response) };
}

async function countSessions(userId: string) {
  return (await runtime.db.query.sessions.findMany({ columns: { id: true }, where: { userId } }))
    .length;
}

// Passkey rows are seeded directly; the native registration ceremony has its own tests.
async function insertPasskey(userId: string, name: string | null, createdAt = new Date()) {
  const [passkey] = await runtime.db
    .insert(passkeys)
    .values({
      userId,
      name,
      publicKey: "public-key",
      credentialID: crypto.randomUUID(),
      counter: 0,
      deviceType: "multiDevice",
      backedUp: true,
      createdAt,
    })
    .returning();
  if (!passkey) {
    throw new Error("Expected passkey");
  }
  return passkey;
}

// The client's error carries only the code, so record the HTTP status of each RPC response.
function createRecordingClient(headers: HeadersInit = {}) {
  let lastStatus = 0;
  const client = createRpcClient(async (request) => {
    const response = await runtime.request(request);
    lastStatus = response.status;
    return response;
  }, headers);
  return { client, getLastStatus: () => lastStatus };
}

// Raw protocol requests send deliberately invalid input without casting it into a typed client.
async function rawAccountRequest(operation: string, input: unknown, cookie = "") {
  const requestId = crypto.randomUUID();
  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/api/rpc/account/${operation}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": requestId,
        ...(cookie && { cookie }),
      },
      body: JSON.stringify({ json: input }),
    }),
  );
  return { requestId, response };
}

const SOME_ID = "019a17e4-3c4b-7000-8000-000000000001";
// One valid and one invalid input per procedure; the contract's keys must match this table.
const ACCOUNT_CASES = {
  me: { input: undefined, invalid: { unexpected: true }, allowsPending: true },
  getSignInOptions: { input: undefined, invalid: { unexpected: true }, isPublic: true },
  completePasswordSetup: {
    input: { newPassword: crypto.randomUUID() },
    invalid: { newPassword: "a".repeat(7) },
    allowsPending: true,
  },
  updateLocale: { input: { locale: "zh-CN" }, invalid: { locale: "fr" } },
  updatePreferences: { input: { themeMode: "dark" }, invalid: { unknown: true } },
  getTwoFactorStatus: { input: undefined, invalid: { unexpected: true } },
  updateProfile: { input: { name: "Forbidden" }, invalid: { name: "" } },
  listSecurityActivity: { input: {}, invalid: { extra: true } },
  listSessions: { input: undefined, invalid: { userId: SOME_ID } },
  revokeSession: { input: { sessionId: SOME_ID }, invalid: { sessionId: "invalid" } },
  revokeOtherSessions: { input: undefined, invalid: {} },
  listPasskeys: { input: undefined, invalid: { userId: SOME_ID } },
  renamePasskey: {
    input: { passkeyId: SOME_ID, name: "Forbidden" },
    invalid: { passkeyId: SOME_ID, name: " " },
  },
  removePasskey: { input: { passkeyId: SOME_ID }, invalid: { passkeyId: "invalid" } },
} satisfies Record<
  keyof typeof orpcContract.account,
  { input: unknown; invalid: unknown; allowsPending?: true; isPublic?: true }
>;

it("covers every account procedure in the access and input tables", () => {
  expect(Object.keys(ACCOUNT_CASES).sort()).toStrictEqual(Object.keys(orpcContract.account).sort());
  expect(Object.keys(ACCOUNT_CASES)).toHaveLength(14);
});

it("rejects absent, pending, disabled and deleted sessions on every account procedure before any write", async () => {
  // Pending bases show that account state outranks first-password setup.
  const pending = await signIn({ isPasswordSetupRequired: true });
  const disabled = await signIn({ isPasswordSetupRequired: true });
  const deleted = await signIn({ isPasswordSetupRequired: true });
  await runtime.db
    .update(users)
    .set({ disabledAt: new Date() })
    .where(eq(users.id, disabled.user.id));
  await runtime.db
    .update(users)
    .set({ deletedAt: new Date(), disabledAt: new Date() })
    .where(eq(users.id, deleted.user.id));
  const denied = [
    { cookie: "", code: "UNAUTHORIZED", codeNumber: 10001, status: 401 },
    { cookie: pending.cookie, code: "PASSWORD_SETUP_REQUIRED", codeNumber: 11002, status: 403 },
    { cookie: disabled.cookie, code: "ACCOUNT_DISABLED", codeNumber: 11001, status: 403 },
    { cookie: deleted.cookie, code: "UNAUTHORIZED", codeNumber: 10001, status: 401 },
  ];
  expect(denied).toHaveLength(4);
  // The public procedure answers every actor; a pending actor's two setup procedures are allowed.
  const requests = denied.flatMap((actor) =>
    Object.entries(ACCOUNT_CASES)
      .filter(([, item]) => actor.cookie !== pending.cookie || !("allowsPending" in item))
      .map(([operation, item]) => ({
        operation,
        input: item.input,
        cookie: actor.cookie,
        status: "isPublic" in item ? 200 : actor.status,
        body:
          "isPublic" in item
            ? { json: { canResetPassword: false, canUseEmailCode: false } }
            : { json: { code: actor.code, data: { tenon: { codeNumber: actor.codeNumber } } } },
      })),
  );
  expect(requests).toHaveLength(4 * 14 - 2);
  for (const { operation, input, cookie, status, body } of requests) {
    const { response, requestId } = await rawAccountRequest(operation, input, cookie);
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject(body);
    expect(await runtime.db.query.auditLogs.findMany({ where: { requestId } })).toStrictEqual([]);
  }
  const actorIds = [pending.user.id, disabled.user.id, deleted.user.id];
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: { in: actorIds } } }),
  ).toStrictEqual([]);
  expect(
    await runtime.db.query.users.findMany({
      columns: { name: true, isPasswordSetupRequired: true },
      where: { id: { in: actorIds } },
    }),
  ).toStrictEqual(actorIds.map(() => ({ name: "Node test", isPasswordSetupRequired: true })));
});

it("rejects one invalid input per account procedure before any write", async () => {
  const { user, cookie } = await signIn();
  for (const [operation, { invalid }] of Object.entries(ACCOUNT_CASES)) {
    const { response, requestId } = await rawAccountRequest(operation, invalid, cookie);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ json: { code: "BAD_REQUEST" } });
    expect(await runtime.db.query.auditLogs.findMany({ where: { requestId } })).toStrictEqual([]);
  }
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  expect((await runtime.db.query.users.findFirst({ where: { id: user.id } }))?.name).toBe(
    "Node test",
  );
});

it("rejects a target userId on own writes without touching either account", async () => {
  const { user, cookie } = await signIn();
  const other = await signIn();
  const passkey = await insertPasskey(user.id, "Kept");
  const inputs = [
    { operation: "updateLocale", input: { locale: "zh-CN", userId: other.user.id } },
    { operation: "updatePreferences", input: { themeMode: "dark", userId: other.user.id } },
    { operation: "updateProfile", input: { name: "Taken over", userId: other.user.id } },
    { operation: "removePasskey", input: { passkeyId: passkey.id, userId: other.user.id } },
  ];
  expect(inputs).toHaveLength(4);
  for (const { operation, input } of inputs) {
    const { response, requestId } = await rawAccountRequest(operation, input, cookie);
    expect(response.status).toBe(400);
    expect(await runtime.db.query.auditLogs.findMany({ where: { requestId } })).toStrictEqual([]);
  }
  const ids = [user.id, other.user.id];
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: { in: ids } } }),
  ).toStrictEqual([]);
  expect(
    (await runtime.db.query.users.findMany({ where: { id: { in: ids } } })).map(({ name }) => name),
  ).toStrictEqual(["Node test", "Node test"]);
  expect(await runtime.db.query.passkeys.findFirst({ where: { id: passkey.id } })).toStrictEqual(
    passkey,
  );
});

it("signs in a database-generated user and returns only the account contract fields", async () => {
  const { user, cookie } = await signIn();
  expect(user.id[14]).toBe("7");
  const getSession = vi.spyOn(runtime.auth.api, "getSession");
  const client = createRpcClient(runtime.request, { cookie });
  await expect(client.account.me()).resolves.toStrictEqual({
    id: user.id,
    email: user.email,
    name: user.name,
    isSuperAdmin: false,
    isPasswordSetupRequired: false,
    preferences: preferencesSchema.parse({}),
    locale: "en",
    permissions: [],
    lastSignInAt: expect.any(String),
  });
  expect(getSession).toHaveBeenCalledTimes(1);
});

it("returns all permissions for a super administrator and refreshes them through the same session", async () => {
  const { user, cookie } = await signIn({ isSuperAdmin: true });
  const client = createRpcClient(runtime.request, { cookie });
  const expected = {
    id: user.id,
    email: user.email,
    name: user.name,
    isSuperAdmin: true,
    isPasswordSetupRequired: false,
    locale: "en",
    preferences: preferencesSchema.parse({}),
    permissions: [...PERMISSIONS],
    lastSignInAt: expect.any(String),
  };
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  expect((await client.account.updateLocale({ locale: "zh-CN" })).locale).toBe("zh-CN");
  expect(
    (await client.account.updatePreferences({ themeMode: "dark" })).preferences.themeMode,
  ).toBe("dark");
  await runtime.db.update(users).set({ isSuperAdmin: false }).where(eq(users.id, user.id));
  await expect(client.account.me()).resolves.toMatchObject({
    isSuperAdmin: false,
    permissions: [],
  });
});

it("rejects the same previously valid cookie after signing out", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  expect((await client.account.me()).id).toBe(user.id);

  const response = await runtime.request(createAuthRequest("/api/auth/sign-out", {}, { cookie }));
  expect(response.status).toBe(200);

  // Keep the original client and cookie to prove server-side revocation.
  await expect(client.account.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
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
    message: "Internal server error.",
    data: {
      tenon: {
        code: "INTERNAL_SERVER_ERROR",
        codeNumber: 10007,
        kind: "internal",
        requestId: "unexpected-rpc-test",
      },
    },
  });
  expect(log).toHaveBeenCalledTimes(1);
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
    message: "Internal server error.",
  });

  expect(log).toHaveBeenCalledTimes(1);
  const line = log.mock.calls[0]?.[0];
  if (typeof line !== "string") {
    throw new Error("Expected a structured log");
  }
  expect(JSON.parse(line)).toStrictEqual({
    timestamp: expect.any(String),
    level: "error",
    msg: "Unexpected RPC error",
    requestId: "output-validation-test",
    trace_id: expect.stringMatching(/^[\da-f]{32}$/),
    operation: "account.me",
    service: "tenon-api",
    runtime: "node",
    environment: "test",
    version: "test",
    commit: "test",
    error: {
      type: "TenonInternalException",
      code: "INTERNAL_SERVER_ERROR",
      kind: "internal",
      message: "Internal server error.",
      stack: expect.any(String),
      causes: [
        { type: "ORPCError", message: "Output validation failed", stack: expect.any(String) },
        { type: "ValidationError", message: "Output validation failed", stack: expect.any(String) },
      ],
    },
  });
  expect(line).not.toContain(secret);
  expect(line).not.toContain(cookie);
});

it("rejects all admin authentication HTTP paths with an admin-role session", async () => {
  const { cookie } = await signIn({ role: "admin" });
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

it("reports pending first-password setup through account.me", async () => {
  const { user, cookie } = await signIn({ isPasswordSetupRequired: true });
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).resolves.toMatchObject({
    id: user.id,
    isPasswordSetupRequired: true,
  });
});

it("completes first-password setup, keeps the calling session and revokes the others", async () => {
  const { user, email, password, cookie } = await signIn({ isPasswordSetupRequired: true });
  const other = await requestSignIn(email, password);
  expect(other.status).toBe(200);
  const otherClient = createRpcClient(runtime.request, { cookie: getSessionCookie(other) });
  await expect(otherClient.account.me()).resolves.toMatchObject({ isPasswordSetupRequired: true });
  expect(await countSessions(user.id)).toBe(2);
  await runtime.db
    .update(users)
    .set({ updatedAt: new Date(0) })
    .where(eq(users.id, user.id));
  await runtime.db
    .update(accounts)
    .set({ updatedAt: new Date(0) })
    .where(eq(accounts.userId, user.id));

  const client = createRpcClient(runtime.request, { cookie });
  const newPassword = crypto.randomUUID();
  await expect(client.account.completePasswordSetup({ newPassword })).resolves.toBeUndefined();
  const stamped = await runtime.db.query.users.findFirst({
    columns: { updatedAt: true },
    where: { id: user.id },
  });
  expect(stamped?.updatedAt.getTime()).toBeGreaterThan(0);
  const credential = await runtime.db.query.accounts.findFirst({
    columns: { updatedAt: true },
    where: { userId: user.id, providerId: "credential" },
  });
  expect(credential?.updatedAt.getTime()).toBeGreaterThan(0);

  await expect(client.account.me()).resolves.toMatchObject({
    id: user.id,
    isPasswordSetupRequired: false,
  });
  await expect(otherClient.account.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect(await countSessions(user.id)).toBe(1);
  expect((await requestSignIn(email, newPassword)).status).toBe(200);
  const initial = await requestSignIn(email, password);
  expect(initial.status).toBe(401);
  await expect(initial.json()).resolves.toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
});

// The access table rejects the 7-character minimum; this keeps the maximum's validation issue.
it("accepts new passwords at both length limits and rejects one past the maximum as a validation issue", async () => {
  const rejected = await signIn({ isPasswordSetupRequired: true });
  const { client: rejectedClient, getLastStatus } = createRecordingClient({
    cookie: rejected.cookie,
  });
  await expect(
    rejectedClient.account.completePasswordSetup({ newPassword: "a".repeat(129) }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    data: {
      tenon: {
        code: "BAD_REQUEST",
        codeNumber: 10005,
        kind: "validation",
        data: { issues: [{ path: ["newPassword"], code: "MAX_LENGTH", params: { max: 128 } }] },
      },
    },
  });
  expect(getLastStatus()).toBe(400);
  await expect(rejectedClient.account.me()).resolves.toMatchObject({
    isPasswordSetupRequired: true,
  });

  for (const newPassword of ["a".repeat(8), "a".repeat(128)]) {
    const { email, cookie } = await signIn({ isPasswordSetupRequired: true });
    const client = createRpcClient(runtime.request, { cookie });
    await expect(client.account.completePasswordSetup({ newPassword })).resolves.toBeUndefined();
    expect((await requestSignIn(email, newPassword)).status).toBe(200);
  }
});

it("rejects reusing the current password and leaves setup pending", async () => {
  const { password, cookie } = await signIn({ isPasswordSetupRequired: true });
  const { client, getLastStatus } = createRecordingClient({
    cookie,
    "x-request-id": "password-reused-test",
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(
    client.account.completePasswordSetup({ newPassword: password }),
  ).rejects.toMatchObject({
    code: "PASSWORD_REUSED",
    data: {
      tenon: {
        code: "PASSWORD_REUSED",
        codeNumber: 20001,
        kind: "business",
        message: "The new password must differ from the current password.",
        requestId: "password-reused-test",
      },
    },
  });
  expect(log).not.toHaveBeenCalled();
  expect(getLastStatus()).toBe(422);
  await expect(client.account.me()).resolves.toMatchObject({ isPasswordSetupRequired: true });
});

it("rejects first-password setup for an account that is not pending", async () => {
  const { email, password, cookie } = await signIn();
  const { client, getLastStatus } = createRecordingClient({ cookie });
  await expect(
    client.account.completePasswordSetup({ newPassword: crypto.randomUUID() }),
  ).rejects.toMatchObject({ code: "PASSWORD_SETUP_NOT_REQUIRED" });
  expect(getLastStatus()).toBe(409);
  expect((await requestSignIn(email, password)).status).toBe(200);
});

it("allows only one concurrent setup from the same session and keeps its winning password", async () => {
  const { email, cookie } = await signIn({ isPasswordSetupRequired: true });
  const passwords = [crypto.randomUUID(), crypto.randomUUID()];
  expect(passwords).toHaveLength(2);
  const client = createRpcClient(runtime.request, { cookie });
  const results = await Promise.allSettled(
    passwords.map((newPassword) => client.account.completePasswordSetup({ newPassword })),
  );
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((result) => result.status === "rejected")).toMatchObject([
    { reason: { code: "PASSWORD_SETUP_NOT_REQUIRED" } },
  ]);
  await expect(client.account.me()).resolves.toMatchObject({ isPasswordSetupRequired: false });
  for (const [index, password] of passwords.entries()) {
    expect((await requestSignIn(email, password)).status).toBe(
      results[index]?.status === "fulfilled" ? 200 : 401,
    );
  }
});

it("reports password reset as available only with an email provider, without a session", async () => {
  const withEmail = createTestRuntime({
    emailLog: createLogger({
      requestId: "email-test",
      level: "error",
      service: "tenon-api",
      runtime: "node",
    }),
  });
  try {
    await expect(
      createRpcClient(withEmail.request).account.getSignInOptions(),
    ).resolves.toStrictEqual({
      canResetPassword: true,
      canUseEmailCode: true,
    });
  } finally {
    await withEmail.pool.end();
  }

  await expect(createRpcClient(runtime.request).account.getSignInOptions()).resolves.toStrictEqual({
    canResetPassword: false,
    canUseEmailCode: false,
  });
});

it("creates one preference on concurrent first saves, reuses it and leaves authentication data alone", async () => {
  const { user, cookie, email, password } = await signIn();
  const other = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const original = await runtime.db.query.users.findFirst({ where: { id: user.id } });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  const saves = await Promise.all([
    client.account.updateLocale({ locale: "zh-CN" }),
    client.account.updateLocale({ locale: "zh-CN" }),
    client.account.updateLocale({ locale: "zh-CN" }),
  ]);
  expect(saves.map(({ locale }) => locale)).toStrictEqual(["zh-CN", "zh-CN", "zh-CN"]);
  const preferences = await runtime.db.query.userPreferences.findMany({
    where: { userId: user.id },
  });
  expect(preferences).toHaveLength(1);
  const preference = preferences[0];
  expect(preference?.id[14]).toBe("7");
  expect((await client.account.me()).locale).toBe("zh-CN");

  const secondSession = await requestSignIn(email, password);
  expect(secondSession.status).toBe(200);
  await expect(
    createRpcClient(runtime.request, { cookie: getSessionCookie(secondSession) }).account.me(),
  ).resolves.toMatchObject({ id: user.id, locale: "zh-CN" });
  await expect(
    createRpcClient(runtime.request, { cookie: other.cookie }).account.me(),
  ).resolves.toMatchObject({ id: other.user.id, locale: "en" });
  await runtime.db
    .update(userPreferences)
    .set({ updatedAt: new Date(0) })
    .where(eq(userPreferences.userId, user.id));
  expect((await client.account.updateLocale({ locale: "en" })).locale).toBe("en");
  const updated = await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } });
  expect(updated).toHaveLength(1);
  expect(updated[0]).toMatchObject({
    id: preference?.id,
    createdAt: preference?.createdAt,
    locale: "en",
  });
  expect(updated[0]?.updatedAt.getTime()).toBeGreaterThan(0);
  expect(await runtime.db.query.users.findFirst({ where: { id: user.id } })).toStrictEqual({
    ...original,
    lastSignInAt: expect.any(Date),
  });
});

it("saves radius 24 through PostgreSQL and keeps it after rejecting 26", async () => {
  const { cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const before = await client.account.me();
  const expected = {
    ...before,
    preferences: {
      ...before.preferences,
      tokens: {
        ...before.preferences.tokens,
        radius: { ...before.preferences.tokens.radius, basePx: 24 },
      },
    },
  };
  await expect(
    client.account.updatePreferences({ tokens: { radius: { basePx: 24 } } }),
  ).resolves.toStrictEqual(expected);
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  await expect(
    client.account.updatePreferences({ tokens: { radius: { basePx: 26 } } }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
  await expect(client.account.me()).resolves.toStrictEqual(expected);
});

it("reads a stored row without a font as following the preset, saves a listed font and rejects another", async () => {
  const { user, cookie } = await signIn();
  const defaults = preferencesSchema.parse({});
  const storedWithoutFont = {
    ...defaults,
    tokens: { ...defaults.tokens, typography: { rootFontSizePx: 16 } },
  };
  await runtime.db
    .insert(userPreferences)
    .values({ userId: user.id, preferences: storedWithoutFont });
  const client = createRpcClient(runtime.request, { cookie });
  const before = await client.account.me();
  expect(before.preferences.tokens.typography).toStrictEqual({ rootFontSizePx: 16, font: null });
  const expected = {
    ...before,
    preferences: {
      ...before.preferences,
      tokens: {
        ...before.preferences.tokens,
        typography: { rootFontSizePx: 16, font: "manrope" },
      },
    },
  };
  await expect(
    client.account.updatePreferences({ tokens: { typography: { font: "manrope" } } }),
  ).resolves.toStrictEqual(expected);
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  expect(
    (await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } }))?.preferences,
  ).toMatchObject({ tokens: { typography: { rootFontSizePx: 16, font: "manrope" } } });
  const { response } = await rawAccountRequest(
    "updatePreferences",
    { tokens: { typography: { font: "inter" } } },
    cookie,
  );
  expect(response.status).toBe(400);
  await expect(response.json()).resolves.toMatchObject({ json: { code: "BAD_REQUEST" } });
  await expect(client.account.me()).resolves.toStrictEqual(expected);
});

it("round-trips every page transition while reads and unrelated writes preserve saved IDs", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  expect((await client.account.me()).preferences.layout.pageTransition).toBe("fade");
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  const transitions = [
    "none",
    "fade",
    "slide",
    "push",
    "zoom",
    "iris",
    "wipe",
    "bands",
    "stack",
    "flow",
    "chop",
    "random",
    "fade-up",
    "fade-scale",
  ] as const;
  expect(transitions).toHaveLength(14);
  for (const pageTransition of transitions) {
    const saved = await client.account.updatePreferences({ layout: { pageTransition } });
    expect(saved.preferences.layout.pageTransition).toBe(pageTransition);
    const stored = await runtime.db.query.userPreferences.findFirst({
      where: { userId: user.id },
    });
    expect(stored?.preferences).toMatchObject({ layout: { pageTransition } });
    await expect(client.account.me()).resolves.toStrictEqual(saved);
    expect(
      await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } }),
    ).toStrictEqual(stored);
    const unrelated = await client.account.updatePreferences({
      layout: { isTabBarVisible: false },
    });
    expect(unrelated.preferences.layout.pageTransition).toBe(pageTransition);
    expect((await client.account.updateLocale({ locale: "zh-CN" })).preferences).toStrictEqual(
      unrelated.preferences,
    );
  }
});

it("merges concurrent appearance fields, returns the full account and preserves language and other accounts", async () => {
  const { user, cookie, email, password } = await signIn();
  const other = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const originalUser = await runtime.db.query.users.findFirst({ where: { id: user.id } });
  const defaults = await client.account.me();
  expect(defaults.preferences).toStrictEqual(preferencesSchema.parse({}));
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  await Promise.all([
    client.account.updatePreferences({ themeMode: "dark", layout: { isTabBarVisible: false } }),
    client.account.updatePreferences({
      layout: { isBreadcrumbVisible: false },
      tokens: { colors: { primary: "#d946ef" } },
    }),
    client.account.updatePreferences({
      layout: {
        tabMaxWidth: 320,
        tabStyle: "solid",
        pageTransition: "none",
        contentSurface: "panel",
      },
    }),
    client.account.updateLocale({ locale: "zh-CN" }),
  ]);
  const expected = {
    ...defaults,
    locale: "zh-CN",
    preferences: {
      ...defaults.preferences,
      themeMode: "dark",
      layout: {
        ...defaults.preferences.layout,
        isTabBarVisible: false,
        isBreadcrumbVisible: false,
        tabMaxWidth: 320,
        tabStyle: "solid",
        pageTransition: "none",
        contentSurface: "panel",
      },
      tokens: {
        ...defaults.preferences.tokens,
        colors: { ...defaults.preferences.tokens.colors, primary: "#d946ef" },
      },
    },
  };
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  const rows = await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } });
  expect(rows).toHaveLength(1);
  await runtime.db
    .update(userPreferences)
    .set({ updatedAt: new Date(0) })
    .where(eq(userPreferences.userId, user.id));
  await expect(
    client.account.updatePreferences({ layout: { isTabBarVisible: true } }),
  ).resolves.toStrictEqual({
    ...expected,
    preferences: {
      ...expected.preferences,
      layout: { ...expected.preferences.layout, isTabBarVisible: true },
    },
  });
  const updated = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  expect(updated?.updatedAt.getTime()).toBeGreaterThan(0);
  expect(updated?.createdAt).toStrictEqual(rows[0]?.createdAt);
  const saved = await client.account.updateLocale({ locale: "en" });
  expect(saved.preferences).toStrictEqual({
    ...expected.preferences,
    layout: { ...expected.preferences.layout, isTabBarVisible: true },
  });
  const secondSession = await requestSignIn(email, password);
  await expect(
    createRpcClient(runtime.request, { cookie: getSessionCookie(secondSession) }).account.me(),
  ).resolves.toMatchObject({ locale: "en", preferences: saved.preferences });
  await expect(
    createRpcClient(runtime.request, { cookie: other.cookie }).account.me(),
  ).resolves.toMatchObject({ preferences: preferencesSchema.parse({}) });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: other.user.id } }),
  ).toStrictEqual([]);
  expect(await runtime.db.query.users.findFirst({ where: { id: user.id } })).toStrictEqual({
    ...originalUser,
    lastSignInAt: expect.any(Date),
  });
});

it("atomically retains sparse Form intent and nested unknown siblings through concurrent setting and clearing", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const defaults = preferencesSchema.parse({});
  await client.account.updatePreferences({ form: { size: null } });
  await runtime.db
    .update(userPreferences)
    .set({
      preferences: {
        ...defaults,
        retiredTheme: "legacy",
        form: { size: "large", labelAlign: "right", retiredField: true },
        tokens: {
          ...defaults.tokens,
          colors: { ...defaults.tokens.colors, futureRole: "retained" },
        },
      },
    })
    .where(eq(userPreferences.userId, user.id));
  await Promise.all([
    client.account.updatePreferences({ form: { size: null, hasColon: false } }),
    client.account.updatePreferences({
      form: { labelWidth: 112 },
      tokens: { radius: { basePx: 0 }, colors: { primary: "#108846" } },
    }),
    client.account.updatePreferences({
      themePreset: "baseline",
      layout: { isSubpanelPinned: true },
    }),
    client.account.updateLocale({ locale: "zh-CN" }),
  ]);
  const saved = await client.account.me();
  expect(saved.preferences.form).toStrictEqual({
    labelAlign: "right",
    labelWidth: 112,
    hasColon: false,
  });
  expect(saved.preferences.tokens.colors).toStrictEqual({
    ...defaults.tokens.colors,
    primary: "#108846",
  });
  expect(saved.preferences.tokens.radius.basePx).toBe(0);
  expect(saved.preferences.themePreset).toBe("baseline");
  expect(saved.preferences.layout.isSubpanelPinned).toBe(true);
  expect(saved.locale).toBe("zh-CN");
  const reset = await client.account.updatePreferences({
    form: {
      layout: null,
      labelWidth: null,
      labelAlign: null,
      requiredMark: null,
      variant: null,
      size: null,
      labelWrap: null,
      hasColon: null,
    },
  });
  expect(reset.preferences.form).toStrictEqual({});
  const stored = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  expect(stored?.preferences).toStrictEqual({
    ...saved.preferences,
    retiredTheme: "legacy",
    form: { retiredField: true },
    tokens: {
      ...saved.preferences.tokens,
      colors: { ...saved.preferences.tokens.colors, futureRole: "retained" },
    },
  });
  const relocalized = await client.account.updateLocale({ locale: "en" });
  expect(relocalized.locale).toBe("en");
  expect(relocalized.preferences).toStrictEqual(reset.preferences);
});

it("serializes the resulting watermark invariant and rolls back an invalid provisional first row", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  await expect(
    client.account.updatePreferences({ components: { watermark: { isEnabled: true, text: "" } } }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    data: {
      tenon: {
        code: "BAD_REQUEST",
        data: { issues: [{ path: ["components", "watermark", "text"], code: "INVALID_VALUE" }] },
      },
    },
  });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  await client.account.updatePreferences({
    components: { watermark: { isEnabled: true, text: "Visible", hasTime: true } },
  });
  // Either individual change is legal, but accepting both would leave an enabled empty watermark.
  const outcomes = await Promise.allSettled([
    client.account.updatePreferences({ components: { watermark: { text: "" } } }),
    client.account.updatePreferences({ components: { watermark: { hasTime: false } } }),
  ]);
  expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const rejected = outcomes.find((result) => result.status === "rejected");
  expect(rejected).toMatchObject({ reason: { code: "BAD_REQUEST" } });
  const saved = await client.account.me();
  expect(saved.preferences.components.watermark.isEnabled).toBe(true);
  expect(
    Boolean(saved.preferences.components.watermark.text.trim()) ||
      saved.preferences.components.watermark.hasTime,
  ).toBe(true);
});

it("does not invent watermark account-name content when the real name is empty", async () => {
  const { user, cookie } = await signIn();
  await runtime.db.update(users).set({ name: "  " }).where(eq(users.id, user.id));
  const client = createRpcClient(runtime.request, { cookie });
  await expect(
    client.account.updatePreferences({
      components: { watermark: { isEnabled: true, text: "", hasAccountName: true } },
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  const saved = await client.account.updatePreferences({
    components: { watermark: { isEnabled: true, text: "", hasAccountName: true, hasTime: true } },
  });
  expect(saved.name).toBe("  ");
  expect(saved.preferences.components.watermark.text).toBe("");
  expect(saved.preferences.components.watermark.hasAccountName).toBe(true);
});

it("keeps locale saves usable after a later empty name leaves a name-only watermark without output", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const saved = await client.account.updatePreferences({
    components: { watermark: { isEnabled: true, text: "", hasAccountName: true } },
  });
  const before = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  await runtime.db.update(users).set({ name: "" }).where(eq(users.id, user.id));
  const relocalized = await client.account.updateLocale({ locale: "zh-CN" });
  expect(relocalized).toMatchObject({ name: "", locale: "zh-CN" });
  expect(relocalized.preferences).toStrictEqual(saved.preferences);
  const after = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  expect(after?.appearanceOptions).toStrictEqual(before?.appearanceOptions);
  expect(after?.layout).toStrictEqual(before?.layout);
  expect(after?.brandColor).toBe(before?.brandColor);
  expect(after?.themeMode).toBe(before?.themeMode);
  expect(after?.locale).toBe("zh-CN");
});

it("does not silently replace invalid persisted layout fields with defaults", async () => {
  const { user, cookie } = await signIn();
  const malformed = { ...preferencesSchema.parse({}), layout: { tabStyle: "invalid" } };
  await runtime.db.insert(userPreferences).values({ userId: user.id, preferences: malformed });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
  });
  expect(log).toHaveBeenCalledOnce();
  expect(
    (await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } }))?.preferences,
  ).toStrictEqual(malformed);
});

it("preserves new option and Form leaves across concurrent first writes and returns complete acknowledgements", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const defaults = await client.account.me();
  await Promise.all([
    client.account.updatePreferences({
      form: { hasColon: false },
      tokens: { colors: { info: "#7c3aed" }, colorPolicy: { isInfoFollowingPrimary: false } },
    }),
    client.account.updatePreferences({
      themePreset: "native-desk",
      form: { labelWidth: 112 },
      tokens: { typography: { rootFontSizePx: 20 } },
    }),
    client.account.updatePreferences({ layout: { tabHeight: 28, isFooterVisible: true } }),
    client.account.updateLocale({ locale: "zh-CN" }),
  ]);
  const expected = {
    ...defaults,
    locale: "zh-CN",
    preferences: {
      ...defaults.preferences,
      themePreset: "native-desk",
      form: { hasColon: false, labelWidth: 112 },
      layout: { ...defaults.preferences.layout, tabHeight: 28, isFooterVisible: true },
      tokens: {
        ...defaults.preferences.tokens,
        colors: { ...defaults.preferences.tokens.colors, info: "#7c3aed" },
        colorPolicy: { ...defaults.preferences.tokens.colorPolicy, isInfoFollowingPrimary: false },
        typography: { ...defaults.preferences.tokens.typography, rootFontSizePx: 20 },
      },
    },
  };
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toHaveLength(1);
  const saved = await client.account.updatePreferences({
    layout: { tabHeight: null },
    tokens: { typography: { rootFontSizePx: null } },
  });
  expect(saved).toStrictEqual({
    ...expected,
    preferences: {
      ...expected.preferences,
      layout: { ...expected.preferences.layout, tabHeight: null },
      tokens: {
        ...expected.preferences.tokens,
        typography: { ...expected.preferences.tokens.typography, rootFontSizePx: null },
      },
    },
  });
  const relocalized = await client.account.updateLocale({ locale: "en" });
  expect(relocalized.locale).toBe("en");
  expect(relocalized.preferences).toStrictEqual(saved.preferences);
});

it("rejects malformed known stored preferences/Form values without deleting unknown or known data", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const invalid = [
    { ...preferencesSchema.parse({}), themePreset: "removed-profile", retiredTheme: true },
    { ...preferencesSchema.parse({}), form: { hasColon: null }, retiredTheme: true },
    {
      ...preferencesSchema.parse({}),
      tokens: {
        ...preferencesSchema.parse({}).tokens,
        typography: { rootFontSizePx: null, font: "removed-font" },
      },
      retiredTheme: true,
    },
  ];
  expect(invalid).toHaveLength(3);
  await runtime.db.insert(userPreferences).values({ userId: user.id });
  for (const preferences of invalid) {
    await runtime.db
      .update(userPreferences)
      .set({ preferences })
      .where(eq(userPreferences.userId, user.id));
    await expect(client.account.me()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(
      (await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } }))
        ?.preferences,
    ).toStrictEqual(preferences);
  }
  expect(log).toHaveBeenCalledTimes(3);
});

it("projects unknown stored layout keys away while keeping subsequent preference and locale saves usable", async () => {
  const { user, cookie } = await signIn();
  const defaults = preferencesSchema.parse({});
  await runtime.db.insert(userPreferences).values({
    userId: user.id,
    preferences: { ...defaults, layout: { isTabBarVisible: false, retiredSidebarMode: "legacy" } },
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const client = createRpcClient(runtime.request, { cookie });
  const initial = await client.account.me();
  expect(initial.preferences.layout).toStrictEqual({ ...defaults.layout, isTabBarVisible: false });
  const changed = await client.account.updatePreferences({
    themeMode: "dark",
    layout: { isBreadcrumbVisible: false },
  });
  expect(changed.preferences).toStrictEqual({
    ...initial.preferences,
    themeMode: "dark",
    layout: { ...initial.preferences.layout, isBreadcrumbVisible: false },
  });
  const relocalized = await client.account.updateLocale({ locale: "zh-CN" });
  expect(relocalized.locale).toBe("zh-CN");
  expect(relocalized.preferences).toStrictEqual(changed.preferences);
  expect(
    (await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } }))?.preferences,
  ).toStrictEqual({
    ...defaults,
    themeMode: "dark",
    layout: { isTabBarVisible: false, isBreadcrumbVisible: false, retiredSidebarMode: "legacy" },
  });
  expect(log).not.toHaveBeenCalled();
});

it("renames an ordinary or super-admin caller with a complete ACK and self-target audit", async () => {
  for (const isSuperAdmin of [false, true]) {
    const { user, cookie } = await signIn({ isSuperAdmin });
    const requestId = crypto.randomUUID();
    const client = createRpcClient(runtime.request, { cookie, "x-request-id": requestId });
    const before = await client.account.me();
    const preferences = await client.account.updatePreferences({
      components: { watermark: { isEnabled: true, hasAccountName: true } },
    });
    const updated = await client.account.updateProfile({ name: "  Renamed member  " });
    expect(updated).toStrictEqual({
      ...before,
      preferences: preferences.preferences,
      name: "Renamed member",
    });
    expect(await client.account.me()).toStrictEqual(updated);
    await client.account.updateProfile({ name: "Renamed member" });
    const audits = await runtime.db.query.auditLogs.findMany({
      where: { requestId },
      orderBy: { occurredAt: "asc" },
    });
    expect(audits).toMatchObject([
      {
        actorId: user.id,
        targetId: user.id,
        action: "user.update",
        outcome: "success",
        details: { changes: { name: { from: user.name, to: "Renamed member" } } },
      },
      {
        actorId: user.id,
        targetId: user.id,
        action: "user.update",
        outcome: "success",
        details: { changes: {} },
      },
    ]);
    expect(audits).toHaveLength(2);
  }
});

it("lists safe own unexpired sessions without native freshness and protects current UUID values", async () => {
  const { user, cookie } = await signIn();
  const other = await signIn();
  const current = await runtime.db.query.sessions.findFirst({ where: { userId: user.id } });
  if (!current) {
    throw new Error("Expected current session");
  }
  const [old, expired] = await runtime.db
    .insert(sessions)
    .values([
      {
        userId: user.id,
        token: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 86400000),
        createdAt: new Date(Date.now() - 172800000),
        ipAddress: "",
        userAgent: "",
      },
      { userId: user.id, token: crypto.randomUUID(), expiresAt: new Date(Date.now() - 1000) },
    ])
    .returning();
  if (!old || !expired) {
    throw new Error("Expected session fixtures");
  }
  const client = createRpcClient(runtime.request, { cookie });
  const listed = await client.account.listSessions();
  expect(listed.items).toHaveLength(2);
  expect(listed.items.find(({ id }) => id === old.id)).toStrictEqual({
    id: old.id,
    ipAddress: null,
    userAgent: null,
    createdAt: old.createdAt.toISOString(),
    lastActiveAt: old.updatedAt.toISOString(),
    isCurrent: false,
  });
  expect(listed.items.find(({ id }) => id === current.id)?.isCurrent).toBe(true);
  for (const item of listed.items) {
    expect(Object.keys(item).sort()).toStrictEqual([
      "createdAt",
      "id",
      "ipAddress",
      "isCurrent",
      "lastActiveAt",
      "userAgent",
    ]);
  }
  const foreign = await runtime.db.query.sessions.findFirst({ where: { userId: other.user.id } });
  if (!foreign) {
    throw new Error("Expected foreign session");
  }
  for (const sessionId of [current.id, current.id.toUpperCase(), foreign.id, crypto.randomUUID()]) {
    await expect(client.account.revokeSession({ sessionId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }
  expect((await client.account.me()).id).toBe(user.id);
  await expect(client.account.revokeSession({ sessionId: old.id })).resolves.toBeUndefined();
  expect(await runtime.db.query.sessions.findFirst({ where: { id: old.id } })).toBeUndefined();
  const replacement = await runtime.db
    .insert(sessions)
    .values({
      userId: user.id,
      token: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 86400000),
    })
    .returning();
  expect(replacement).toHaveLength(1);
  await expect(client.account.revokeOtherSessions()).resolves.toBeUndefined();
  expect(
    (await runtime.db.query.sessions.findMany({ where: { userId: user.id } })).map(({ id }) => id),
  ).toStrictEqual([current.id]);
  await expect(client.account.revokeOtherSessions()).resolves.toBeUndefined();
  expect((await client.account.listSessions()).items.map(({ id }) => id)).toStrictEqual([
    current.id,
  ]);
  expect((await createRpcClient(runtime.request, { cookie: other.cookie }).account.me()).id).toBe(
    other.user.id,
  );
});

it("lists, renames and removes only the caller's passkeys and audits removal with its name", async () => {
  const { user, cookie } = await signIn();
  const other = await signIn();
  const older = await insertPasskey(user.id, "Older", new Date("2026-10-01T00:00:00.123Z"));
  const newer = await insertPasskey(user.id, "Newer", new Date("2026-10-02T00:00:00Z"));
  const unnamed = await insertPasskey(user.id, null, new Date("2026-09-30T00:00:00Z"));
  const foreign = await insertPasskey(other.user.id, "Foreign");
  const client = createRpcClient(runtime.request, { cookie });
  expect(await client.account.listPasskeys()).toStrictEqual({
    items: [
      { id: newer.id, name: "Newer", createdAt: "2026-10-02T00:00:00.000Z" },
      { id: older.id, name: "Older", createdAt: "2026-10-01T00:00:00.123Z" },
      { id: unnamed.id, name: null, createdAt: "2026-09-30T00:00:00.000Z" },
    ],
  });

  await expect(
    client.account.renamePasskey({ passkeyId: older.id, name: "  Work laptop  " }),
  ).resolves.toStrictEqual({ passkeyId: older.id });
  expect((await runtime.db.query.passkeys.findFirst({ where: { id: older.id } }))?.name).toBe(
    "Work laptop",
  );
  for (const passkeyId of [foreign.id, crypto.randomUUID()]) {
    await expect(
      client.account.renamePasskey({ passkeyId, name: "Taken over" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(client.account.removePasskey({ passkeyId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }
  expect(await runtime.db.query.passkeys.findFirst({ where: { id: foreign.id } })).toStrictEqual(
    foreign,
  );

  // SQL compares UUID values, so another spelling of the caller's own ID still matches.
  await expect(
    client.account.removePasskey({ passkeyId: older.id.toUpperCase() }),
  ).resolves.toStrictEqual({ passkeyId: older.id });
  await expect(client.account.removePasskey({ passkeyId: unnamed.id })).resolves.toStrictEqual({
    passkeyId: unnamed.id,
  });
  expect(
    (await runtime.db.query.passkeys.findMany({ where: { userId: user.id } })).map(({ id }) => id),
  ).toStrictEqual([newer.id]);
  const audits = await runtime.db.query.auditLogs.findMany({
    columns: { action: true, actorId: true, outcome: true, errorCode: true, details: true },
    where: { targetId: user.id, action: { ne: "user.signIn" } },
    orderBy: { occurredAt: "asc" },
  });
  const notFound = {
    action: "user.removePasskey",
    actorId: user.id,
    outcome: "failure",
    errorCode: "NOT_FOUND",
    details: {},
  };
  expect(audits).toStrictEqual([
    notFound,
    notFound,
    {
      action: "user.removePasskey",
      actorId: user.id,
      outcome: "success",
      errorCode: null,
      details: { changes: {}, passkeyName: "Work laptop" },
    },
    {
      action: "user.removePasskey",
      actorId: user.id,
      outcome: "success",
      errorCode: null,
      details: { changes: {} },
    },
  ]);
  const activity = await client.account.listSecurityActivity({});
  expect(
    activity.items
      .filter(({ action, outcome }) => action === "user.removePasskey" && outcome === "success")
      .map(({ passkeyName }) => passkeyName),
  ).toStrictEqual([null, "Work laptop"]);
});

it("rechecks lifecycle and owned current session after a real user-lock wait", async () => {
  const operations = [
    "updateProfile",
    "revokeSession",
    "revokeOtherSessions",
    "renamePasskey",
    "removePasskey",
  ] as const;
  expect(operations).toHaveLength(5);
  for (const operation of operations) {
    for (const mutation of ["revoke", "disable", "pending", "delete"] as const) {
      const { user, cookie } = await signIn();
      const [other] = await runtime.db
        .insert(sessions)
        .values({
          userId: user.id,
          token: crypto.randomUUID(),
          expiresAt: new Date(Date.now() + 86400000),
        })
        .returning();
      if (!other) {
        throw new Error("Expected target session");
      }
      const passkey = await insertPasskey(user.id, "Before lock");
      const held = await runtime.pool.connect();
      try {
        await held.query("begin");
        const {
          rows: [backend],
        } = await held.query<{ pid: number }>("select pg_backend_pid() as pid");
        if (!backend) {
          throw new Error("Expected database backend");
        }
        await held.query("select id from users where id=$1 for update", [user.id]);
        const client = createRpcClient(runtime.request, { cookie });
        let request;
        if (operation === "updateProfile") {
          request = client.account.updateProfile({ name: "Stale rename" });
        } else if (operation === "revokeSession") {
          request = client.account.revokeSession({ sessionId: other.id });
        } else if (operation === "renamePasskey") {
          request = client.account.renamePasskey({ passkeyId: passkey.id, name: "Stale" });
        } else if (operation === "removePasskey") {
          request = client.account.removePasskey({ passkeyId: passkey.id });
        } else {
          request = client.account.revokeOtherSessions();
        }
        const outcome = Promise.allSettled([request]);
        await vi.waitFor(
          async () => {
            const waiting = await runtime.pool.query(
              "select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid))",
              [backend.pid],
            );
            expect(waiting.rowCount).toBeGreaterThan(0);
          },
          { timeout: 5000, interval: 10 },
        );
        if (mutation === "revoke") {
          await held.query("delete from sessions where user_id=$1 and id<>$2", [user.id, other.id]);
        } else if (mutation === "disable") {
          await held.query("update users set disabled_at=now() where id=$1", [user.id]);
        } else if (mutation === "pending") {
          await held.query("update users set is_password_setup_required=true where id=$1", [
            user.id,
          ]);
        } else {
          await held.query("update users set deleted_at=now() where id=$1", [user.id]);
        }
        await held.query("commit");
        const code = {
          revoke: "UNAUTHORIZED",
          disable: "ACCOUNT_DISABLED",
          pending: "PASSWORD_SETUP_REQUIRED",
          delete: "UNAUTHORIZED",
        }[mutation];
        expect(await outcome).toMatchObject([{ status: "rejected", reason: { code } }]);
        expect((await runtime.db.query.users.findFirst({ where: { id: user.id } }))?.name).toBe(
          user.name,
        );
        expect(
          await runtime.db.query.sessions.findFirst({ where: { id: other.id } }),
        ).toBeDefined();
        expect(
          await runtime.db.query.passkeys.findFirst({ where: { id: passkey.id } }),
        ).toStrictEqual(passkey);
      } finally {
        await held.query("rollback");
        held.release();
      }
    }
  }
});

it("rolls back self-rename, passkey removal and session-only administration when success audit or complete projection fails", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const isolated = createTestRuntime({ databaseUrl: database.url });
  try {
    const password = crypto.randomUUID();
    const admin = await isolated.auth.api.createUser({
      body: {
        email: `${crypto.randomUUID()}@rollback.test`,
        password,
        name: "Before rename",
        data: { isSuperAdmin: true },
      },
    });
    const target = await isolated.auth.api.createUser({
      body: { email: `${crypto.randomUUID()}@rollback.test`, password, name: "Target" },
    });
    const response = await isolated.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: admin.user.email, password },
        { "x-real-ip": "192.0.2.230" },
      ),
    );
    await isolated.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: target.user.email, password },
        { "x-real-ip": "192.0.2.231" },
      ),
    );
    const client = createRpcClient(isolated.request, { cookie: getSessionCookie(response) });
    const targetSessions = await isolated.db.query.sessions.findMany({
      where: { userId: target.user.id },
    });
    const [passkey] = await isolated.db
      .insert(passkeys)
      .values({
        userId: admin.user.id,
        name: "Kept",
        publicKey: "public-key",
        credentialID: crypto.randomUUID(),
        counter: 0,
        deviceType: "multiDevice",
        backedUp: true,
      })
      .returning();
    if (!passkey) {
      throw new Error("Expected passkey");
    }
    await isolated.pool.query(
      "alter table audit_logs add constraint reject_success_fixture check(false) not valid",
    );
    await expect(client.account.updateProfile({ name: "Must roll back" })).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    expect((await isolated.db.query.users.findFirst({ where: { id: admin.user.id } }))?.name).toBe(
      "Before rename",
    );
    await expect(client.user.revokeSessions({ userId: target.user.id })).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    expect(
      await isolated.db.query.sessions.findMany({ where: { userId: target.user.id } }),
    ).toStrictEqual(targetSessions);
    await expect(client.account.removePasskey({ passkeyId: passkey.id })).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    expect(await isolated.db.query.passkeys.findFirst({ where: { id: passkey.id } })).toStrictEqual(
      passkey,
    );
    expect(
      (await isolated.db.query.auditLogs.findMany()).filter((row) => row.action !== "user.signIn"),
    ).toStrictEqual([]);
    await isolated.pool.query("alter table audit_logs drop constraint reject_success_fixture");
    await isolated.db.insert(userPreferences).values({
      userId: admin.user.id,
      preferences: {
        ...preferencesSchema.parse({}),
        tokens: { ...preferencesSchema.parse({}).tokens, radius: { basePx: 99 } },
      },
    });
    await expect(
      client.account.updateProfile({ name: "Projection rolls back" }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect((await isolated.db.query.users.findFirst({ where: { id: admin.user.id } }))?.name).toBe(
      "Before rename",
    );
    expect(
      (await isolated.db.query.auditLogs.findMany()).filter((row) => row.action !== "user.signIn"),
    ).toStrictEqual([]);
  } finally {
    await isolated.pool.end();
    await database.drop();
  }
});

const EXPIRING_ACCOUNT_OPERATIONS = [
  "updateProfile",
  "revokeSession",
  "revokeOtherSessions",
] as const;
it("covers all three own mutation expiry boundaries", () => {
  expect(EXPIRING_ACCOUNT_OPERATIONS).toHaveLength(3);
});
it.each(EXPIRING_ACCOUNT_OPERATIONS)(
  "rejects account.%s when the current session naturally expires during its real lock wait",
  async (operation) => {
    const { user, cookie } = await signIn();
    const client = createRpcClient(runtime.request, { cookie });

    const current = await runtime.db.query.sessions.findFirst({ where: { userId: user.id } });
    if (!current) {
      throw new Error("Expected current session");
    }
    const [other] = await runtime.db
      .insert(sessions)
      .values({
        userId: user.id,
        token: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 86400000),
      })
      .returning();
    if (!other) {
      throw new Error("Expected other session");
    }
    const beforeUser = await runtime.db.query.users.findFirst({ where: { id: user.id } });
    const held = await runtime.pool.connect();
    try {
      await held.query("begin");
      const {
        rows: [backend],
      } = await held.query<{ pid: number }>("select pg_backend_pid() as pid");
      if (!backend) {
        throw new Error("Expected database backend");
      }
      await held.query("select id from users where id=$1 for update", [user.id]);
      let request;
      if (operation === "updateProfile") {
        request = client.account.updateProfile({ name: "Expired caller rename" });
      } else if (operation === "revokeSession") {
        request = client.account.revokeSession({ sessionId: other.id });
      } else {
        request = client.account.revokeOtherSessions();
      }
      const outcome = Promise.allSettled([request]);
      let blockedPid: number | undefined;
      await vi.waitFor(
        async () => {
          const waiting = await runtime.pool.query<{ pid: number; wasValidAtStart: boolean }>(
            'select a.pid, s.expires_at>a.xact_start as "wasValidAtStart" from pg_stat_activity a join sessions s on s.id=$2 where $1=any(pg_blocking_pids(a.pid))',
            [backend.pid, current.id],
          );
          expect(waiting.rows).toHaveLength(1);
          expect(waiting.rows[0]?.wasValidAtStart).toBe(true);
          blockedPid = waiting.rows[0]?.pid;
        },
        { timeout: 5000, interval: 10 },
      );
      if (blockedPid === undefined) {
        throw new Error("Expected blocked caller transaction");
      }
      // The caller already passed middleware and began its transaction; expiry remains in the future.
      // One statement sets and checks the expiry against its own start time, so no runner delay
      // between two queries can expire the session before the precondition is read.
      const startsValid = await held.query<{
        isUnexpired: boolean;
        isAfterTransactionStart: boolean;
      }>(
        `update sessions set expires_at=statement_timestamp()+interval '100 milliseconds' where id=$1 returning expires_at>statement_timestamp() as "isUnexpired", expires_at>(select xact_start from pg_stat_activity where pid=$2) as "isAfterTransactionStart"`,
        [current.id, blockedPid],
      );
      expect(startsValid.rows).toStrictEqual([
        { isUnexpired: true, isAfterTransactionStart: true },
      ]);
      // Observe natural database-clock expiry, then release the lock; no guessed sleep establishes it.
      await vi.waitFor(
        async () => {
          const expired = await held.query<{
            isExpired: boolean;
            transactionTimeStillAdmits: boolean;
          }>(
            'select expires_at<=clock_timestamp() as "isExpired", expires_at>(select xact_start from pg_stat_activity where pid=$2) as "transactionTimeStillAdmits" from sessions where id=$1',
            [current.id, blockedPid],
          );
          expect(expired.rows).toStrictEqual([
            { isExpired: true, transactionTimeStillAdmits: true },
          ]);
        },
        { timeout: 5000, interval: 10 },
      );
      await held.query("commit");
      expect(await outcome).toMatchObject([
        { status: "rejected", reason: { code: "UNAUTHORIZED" } },
      ]);
      expect(await runtime.db.query.users.findFirst({ where: { id: user.id } })).toStrictEqual(
        beforeUser,
      );
      expect(await runtime.db.query.sessions.findFirst({ where: { id: other.id } })).toStrictEqual(
        other,
      );
      expect(
        await runtime.db.query.auditLogs.findMany({
          where: { actorId: user.id, action: { ne: "user.signIn" } },
        }),
      ).toStrictEqual([]);
    } finally {
      await held.query("rollback");
      held.release();
    }
  },
);

it("applies a complete nested preset and resets all current personal inputs with one full ACK", async () => {
  const { cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  await client.account.updateLocale({ locale: "zh-CN" });
  const before = await client.account.updatePreferences({
    themeMode: "dark",
    tokens: {
      typography: { rootFontSizePx: 20, font: "figtree" },
      colorPolicy: { isGrayscaleEnabled: true },
    },
    layout: { isTabBarVisible: false },
    form: { size: "small", hasColon: false },
    components: { watermark: { text: "Independent" } },
  });
  const preset = {
    themePreset: "enterprise-grid" as const,
    tokens: {
      colors: {
        primary: "#108846",
        info: "#0284c7",
        success: "#108846",
        warning: "#d97706",
        error: "#dc2626",
      },
      typography: { font: null },
      radius: { basePx: 2 },
    },
  };
  const saved = await client.account.updatePreferences(preset);
  expect(saved.preferences).toStrictEqual({
    ...before.preferences,
    themePreset: "enterprise-grid",
    tokens: {
      ...before.preferences.tokens,
      colors: preset.tokens.colors,
      typography: { rootFontSizePx: 20, font: null },
      radius: preset.tokens.radius,
    },
  });
  const defaults = preferencesSchema.parse({});
  const reset = await client.account.updatePreferences({
    ...defaults,
    form: {
      layout: null,
      labelWidth: null,
      labelAlign: null,
      requiredMark: null,
      variant: null,
      size: null,
      labelWrap: null,
      hasColon: null,
    },
  });
  expect(reset.locale).toBe("zh-CN");
  expect(reset.preferences).toStrictEqual(defaults);
  expect((await client.account.me()).preferences).toStrictEqual(defaults);
});
