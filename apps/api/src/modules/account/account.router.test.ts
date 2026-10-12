import { eq } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vite-plus/test";

import { userPreferences } from "#/infra/db/schema/account.table.ts";
import { accounts, sessions, users } from "#/infra/db/schema/auth.table.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import { appearanceSchema, USER_STATUS } from "@tenon/contracts/schemas";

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
    appearance: appearanceSchema.parse({}),
    locale: "en",
    permissions: [],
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
    appearance: appearanceSchema.parse({}),
    permissions: [...PERMISSIONS],
  };
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  await expect(client.account.updateLocale({ locale: "zh-CN" })).resolves.toStrictEqual({
    ...expected,
    locale: "zh-CN",
  });
  const appearance = { ...expected.appearance, themeMode: "dark" };
  await expect(client.account.updatePreferences({ themeMode: "dark" })).resolves.toStrictEqual({
    ...expected,
    locale: "zh-CN",
    appearance,
  });
  await runtime.db.update(users).set({ isSuperAdmin: false }).where(eq(users.id, user.id));
  await expect(client.account.me()).resolves.toStrictEqual({
    ...expected,
    locale: "zh-CN",
    appearance,
    permissions: [],
    isSuperAdmin: false,
  });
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
    isSuperAdmin: false,
    isPasswordSetupRequired: false,
    appearance: appearanceSchema.parse({}),
    locale: "en",
    permissions: [],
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

it("rejects GET RPC requests and all admin authentication HTTP paths", async () => {
  const { cookie } = await signIn({ role: "admin" });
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

it("reports pending first-password setup through account.me", async () => {
  const { user, cookie } = await signIn({ isPasswordSetupRequired: true });
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).resolves.toStrictEqual({
    id: user.id,
    email: user.email,
    name: user.name,
    isSuperAdmin: false,
    isPasswordSetupRequired: true,
    appearance: appearanceSchema.parse({}),
    locale: "en",
    permissions: [],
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

  await expect(client.account.me()).resolves.toStrictEqual({
    id: user.id,
    email,
    name: user.name,
    isSuperAdmin: false,
    isPasswordSetupRequired: false,
    appearance: appearanceSchema.parse({}),
    locale: "en",
    permissions: [],
  });
  await expect(otherClient.account.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect(await countSessions(user.id)).toBe(1);
  expect((await requestSignIn(email, newPassword)).status).toBe(200);
  const initial = await requestSignIn(email, password);
  expect(initial.status).toBe(401);
  await expect(initial.json()).resolves.toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
});

it("accepts new passwords at the length limits and rejects passwords outside them", async () => {
  const rejected = await signIn({ isPasswordSetupRequired: true });
  const { client: rejectedClient, getLastStatus } = createRecordingClient({
    cookie: rejected.cookie,
  });
  for (const newPassword of ["a".repeat(7), "a".repeat(129)]) {
    await expect(
      rejectedClient.account.completePasswordSetup({ newPassword }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      data: {
        tenon: {
          code: "BAD_REQUEST",
          codeNumber: 10005,
          kind: "validation",
          data: {
            issues: [
              {
                path: ["newPassword"],
                code: newPassword.length < 8 ? "MIN_LENGTH" : "MAX_LENGTH",
                params: newPassword.length < 8 ? { min: 8 } : { max: 128 },
              },
            ],
          },
        },
      },
    });
    expect(getLastStatus()).toBe(400);
  }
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

it("rejects first-password setup without a session", async () => {
  const { client, getLastStatus } = createRecordingClient();
  await expect(
    client.account.completePasswordSetup({ newPassword: crypto.randomUUID() }),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect(getLastStatus()).toBe(401);
});

it("re-checks account state on every request of an existing session", async () => {
  const cases = [
    { state: { disabledAt: new Date() }, code: "ACCOUNT_DISABLED", status: 403 },
    { state: { deletedAt: new Date() }, code: "UNAUTHORIZED", status: 401 },
    {
      state: { deletedAt: new Date(), disabledAt: new Date() },
      code: "UNAUTHORIZED",
      status: 401,
    },
  ];
  expect(cases).toHaveLength(3);
  for (const { state, code, status } of cases) {
    // Pending accounts show that the account state outranks first-password setup.
    const { user, cookie } = await signIn({ isPasswordSetupRequired: true });
    const { client, getLastStatus } = createRecordingClient({ cookie });
    await expect(client.account.me()).resolves.toMatchObject({ isPasswordSetupRequired: true });

    await runtime.db.update(users).set(state).where(eq(users.id, user.id));
    await expect(client.account.me()).rejects.toMatchObject({ code });
    expect(getLastStatus()).toBe(status);
    await expect(
      client.account.completePasswordSetup({ newPassword: crypto.randomUUID() }),
    ).rejects.toMatchObject({ code });
    expect(getLastStatus()).toBe(status);
    await expect(client.account.signInOptions()).resolves.toStrictEqual({
      canResetPassword: false,
    });
    await expect(
      runtime.db.query.users.findFirst({
        columns: { isPasswordSetupRequired: true },
        where: { id: user.id },
      }),
    ).resolves.toStrictEqual({ isPasswordSetupRequired: true });
  }
});

it("reports password reset as available only with a mail provider, without a session", async () => {
  const withMail = createTestRuntime({
    mailLog: createLogger({
      requestId: "mail-test",
      level: "error",
      service: "tenon-api",
      runtime: "node",
    }),
  });
  try {
    await expect(createRpcClient(withMail.request).account.signInOptions()).resolves.toStrictEqual({
      canResetPassword: true,
    });
  } finally {
    await withMail.pool.end();
  }

  const client = createRpcClient(runtime.request);
  await expect(client.account.signInOptions()).resolves.toStrictEqual({ canResetPassword: false });
  // @ts-expect-error account.signInOptions takes no input
  await expect(client.account.signInOptions({ unexpected: true })).rejects.toMatchObject({
    code: "BAD_REQUEST",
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
  const expected = {
    id: user.id,
    email,
    name: user.name,
    isSuperAdmin: false,
    isPasswordSetupRequired: false,
    appearance: appearanceSchema.parse({}),
    locale: "zh-CN",
    permissions: [],
  };
  const saves = await Promise.all([
    client.account.updateLocale({ locale: "zh-CN" }),
    client.account.updateLocale({ locale: "zh-CN" }),
    client.account.updateLocale({ locale: "zh-CN" }),
  ]);
  expect(saves).toStrictEqual([expected, expected, expected]);
  const preferences = await runtime.db.query.userPreferences.findMany({
    where: { userId: user.id },
  });
  expect(preferences).toHaveLength(1);
  const preference = preferences[0];
  expect(preference?.id[14]).toBe("7");
  await expect(client.account.me()).resolves.toStrictEqual(expected);

  const secondSession = await requestSignIn(email, password);
  expect(secondSession.status).toBe(200);
  await expect(
    createRpcClient(runtime.request, { cookie: getSessionCookie(secondSession) }).account.me(),
  ).resolves.toStrictEqual(expected);
  await expect(
    createRpcClient(runtime.request, { cookie: other.cookie }).account.me(),
  ).resolves.toMatchObject({ id: other.user.id, locale: "en" });
  await runtime.db
    .update(userPreferences)
    .set({ updatedAt: new Date(0) })
    .where(eq(userPreferences.userId, user.id));
  await expect(client.account.updateLocale({ locale: "en" })).resolves.toStrictEqual({
    ...expected,
    locale: "en",
  });
  const updated = await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } });
  expect(updated).toHaveLength(1);
  expect(updated[0]).toMatchObject({
    id: preference?.id,
    createdAt: preference?.createdAt,
    locale: "en",
  });
  expect(updated[0]?.updatedAt.getTime()).toBeGreaterThan(0);
  expect(await runtime.db.query.users.findFirst({ where: { id: user.id } })).toStrictEqual(
    original,
  );
});

it("rejects locale writes without full authentication or with invalid or target-user input", async () => {
  await expect(
    createRpcClient(runtime.request).account.updateLocale({ locale: "zh-CN" }),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const pending = await signIn({ isPasswordSetupRequired: true });
  await expect(
    createRpcClient(runtime.request, { cookie: pending.cookie }).account.updateLocale({
      locale: "zh-CN",
    }),
  ).rejects.toMatchObject({ code: "PASSWORD_SETUP_REQUIRED" });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: pending.user.id } }),
  ).toStrictEqual([]);

  const { user, cookie } = await signIn();
  const invalidInputs = [
    { locale: "fr" },
    { locale: null },
    {},
    { locale: "zh-CN", userId: pending.user.id },
  ];
  expect(invalidInputs).toHaveLength(4);
  for (const input of invalidInputs) {
    const response = await runtime.request(
      new Request(`${TEST_ORIGIN}/api/rpc/account/updateLocale`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ json: input }),
      }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ json: { code: "BAD_REQUEST" } });
  }
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
});

it("keeps locale writes behind account RPC when generic auth user updates include preference fields", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  await client.account.updateLocale({ locale: "zh-CN" });
  const original = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  for (const locale of ["en", "invalid", "", null]) {
    await runtime.request(
      createAuthRequest(
        "/api/auth/update-user",
        { locale, preferences: { locale }, userId: crypto.randomUUID() },
        { cookie },
      ),
    );
    expect(
      await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } }),
    ).toStrictEqual(original);
  }
  await expect(client.account.me()).resolves.toMatchObject({ locale: "zh-CN" });
});

it("saves radius 24 through PostgreSQL and keeps it after rejecting 26", async () => {
  const { cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const before = await client.account.me();
  const expected = { ...before, appearance: { ...before.appearance, radius: 24 } };
  await expect(client.account.updatePreferences({ radius: 24 })).resolves.toStrictEqual(expected);
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  await expect(client.account.updatePreferences({ radius: 26 })).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
  await expect(client.account.me()).resolves.toStrictEqual(expected);
});

it("merges concurrent appearance fields, returns the full account and preserves language and other accounts", async () => {
  const { user, cookie, email, password } = await signIn();
  const other = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const originalUser = await runtime.db.query.users.findFirst({ where: { id: user.id } });
  const defaults = await client.account.me();
  expect(defaults.appearance).toStrictEqual(appearanceSchema.parse({}));
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  await Promise.all([
    client.account.updatePreferences({ themeMode: "dark", layout: { tabs: false } }),
    client.account.updatePreferences({ brandColor: "#d946ef", layout: { breadcrumb: false } }),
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
    appearance: {
      ...defaults.appearance,
      themeMode: "dark",
      brandColor: "#d946ef",
      layout: {
        ...defaults.appearance.layout,
        tabs: false,
        breadcrumb: false,
        tabMaxWidth: 320,
        tabStyle: "solid",
        pageTransition: "none",
        contentSurface: "panel",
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
  await expect(client.account.updatePreferences({ layout: { tabs: true } })).resolves.toStrictEqual(
    {
      ...expected,
      appearance: { ...expected.appearance, layout: { ...expected.appearance.layout, tabs: true } },
    },
  );
  const updated = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  expect(updated?.updatedAt.getTime()).toBeGreaterThan(0);
  expect(updated?.createdAt).toStrictEqual(rows[0]?.createdAt);
  const saved = await client.account.updateLocale({ locale: "en" });
  expect(saved.appearance).toStrictEqual({
    ...expected.appearance,
    layout: { ...expected.appearance.layout, tabs: true },
  });
  const secondSession = await requestSignIn(email, password);
  await expect(
    createRpcClient(runtime.request, { cookie: getSessionCookie(secondSession) }).account.me(),
  ).resolves.toStrictEqual(saved);
  await expect(
    createRpcClient(runtime.request, { cookie: other.cookie }).account.me(),
  ).resolves.toMatchObject({ appearance: appearanceSchema.parse({}) });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: other.user.id } }),
  ).toStrictEqual([]);
  expect(await runtime.db.query.users.findFirst({ where: { id: user.id } })).toStrictEqual(
    originalUser,
  );
});

it("atomically retains sparse Form intent and unrelated options through concurrent setting and clearing", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const clearedFirst = await client.account.updatePreferences({ form: { size: null } });
  expect(clearedFirst.appearance.form).toStrictEqual({});
  await runtime.pool.query(
    "update user_preferences set appearance_options = $1 where user_id = $2",
    [
      JSON.stringify({ retiredTheme: "legacy", formSize: "large", formLabelAlign: "right" }),
      user.id,
    ],
  );
  await Promise.all([
    client.account.updatePreferences({ form: { size: null, hasColon: false } }),
    client.account.updatePreferences({ form: { labelWidth: 112 }, radius: 0 }),
    client.account.updatePreferences({
      themeProfile: "baseline",
      layout: { isSubpanelPinned: true },
    }),
    client.account.updateLocale({ locale: "zh-CN" }),
  ]);
  const saved = await client.account.me();
  expect(saved.appearance.form).toStrictEqual({
    labelAlign: "right",
    labelWidth: 112,
    hasColon: false,
  });
  expect(saved.appearance.radius).toBe(0);
  expect(saved.appearance.themeProfile).toBe("baseline");
  expect(saved.appearance.layout.isSubpanelPinned).toBe(true);
  expect(saved.locale).toBe("zh-CN");
  const stored = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  expect(stored?.appearanceOptions).toStrictEqual({
    retiredTheme: "legacy",
    formLabelAlign: "right",
    formLabelWidth: 112,
    formHasColon: false,
    radius: 0,
    themeProfile: "baseline",
  });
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
  expect(reset.appearance.form).toStrictEqual({});
  expect(reset.appearance.radius).toBe(0);
  expect(reset.appearance.layout.isSubpanelPinned).toBe(true);
  const row = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  expect(row?.appearanceOptions).toStrictEqual({
    retiredTheme: "legacy",
    radius: 0,
    themeProfile: "baseline",
  });
  await expect(client.account.updateLocale({ locale: "en" })).resolves.toStrictEqual({
    ...reset,
    locale: "en",
  });
});

it("serializes the resulting watermark invariant and rolls back an invalid provisional first row", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  await expect(
    client.account.updatePreferences({ isWatermarkEnabled: true, watermarkText: "" }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    data: {
      tenon: {
        code: "BAD_REQUEST",
        data: { issues: [{ path: ["watermarkText"], code: "INVALID_VALUE" }] },
      },
    },
  });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  await client.account.updatePreferences({
    isWatermarkEnabled: true,
    watermarkText: "Visible",
    hasWatermarkTime: true,
  });
  // Either individual change is legal, but accepting both would leave an enabled empty watermark.
  const outcomes = await Promise.allSettled([
    client.account.updatePreferences({ watermarkText: "" }),
    client.account.updatePreferences({ hasWatermarkTime: false }),
  ]);
  expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const rejected = outcomes.find((result) => result.status === "rejected");
  expect(rejected).toMatchObject({ reason: { code: "BAD_REQUEST" } });
  const saved = await client.account.me();
  expect(saved.appearance.isWatermarkEnabled).toBe(true);
  expect(Boolean(saved.appearance.watermarkText.trim()) || saved.appearance.hasWatermarkTime).toBe(
    true,
  );
});

it("does not invent watermark account-name content when the real name is empty", async () => {
  const { user, cookie } = await signIn();
  await runtime.db.update(users).set({ name: "  " }).where(eq(users.id, user.id));
  const client = createRpcClient(runtime.request, { cookie });
  await expect(
    client.account.updatePreferences({
      isWatermarkEnabled: true,
      watermarkText: "",
      hasWatermarkAccountName: true,
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
  const saved = await client.account.updatePreferences({
    isWatermarkEnabled: true,
    watermarkText: "",
    hasWatermarkAccountName: true,
    hasWatermarkTime: true,
  });
  expect(saved.name).toBe("  ");
  expect(saved.appearance.watermarkText).toBe("");
  expect(saved.appearance.hasWatermarkAccountName).toBe(true);
});

it("keeps locale saves usable after a later empty name leaves a name-only watermark without output", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const saved = await client.account.updatePreferences({
    isWatermarkEnabled: true,
    watermarkText: "",
    hasWatermarkAccountName: true,
  });
  const before = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  await runtime.db.update(users).set({ name: "" }).where(eq(users.id, user.id));
  await expect(client.account.updateLocale({ locale: "zh-CN" })).resolves.toStrictEqual({
    ...saved,
    name: "",
    locale: "zh-CN",
  });
  const after = await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } });
  expect(after?.appearanceOptions).toStrictEqual(before?.appearanceOptions);
  expect(after?.layout).toStrictEqual(before?.layout);
  expect(after?.brandColor).toBe(before?.brandColor);
  expect(after?.themeMode).toBe(before?.themeMode);
  expect(after?.locale).toBe("zh-CN");
});

it("rejects invalid appearance patches and account states before writing preferences", async () => {
  await expect(
    createRpcClient(runtime.request).account.updatePreferences({ themeMode: "dark" }),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const pending = await signIn({ isPasswordSetupRequired: true });
  await expect(
    createRpcClient(runtime.request, { cookie: pending.cookie }).account.updatePreferences({
      themeMode: "dark",
    }),
  ).rejects.toMatchObject({ code: "PASSWORD_SETUP_REQUIRED" });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: pending.user.id } }),
  ).toStrictEqual([]);
  const { user, cookie } = await signIn();
  const inputs = [
    {},
    { layout: {} },
    { themeMode: "dark", userId: pending.user.id },
    { themeMode: "auto" },
    { brandColor: "#ABCDEF" },
    { brandColor: "#abc" },
    { layout: { tabs: null } },
    { layout: { tabMaxWidth: 121 } },
    { layout: { tabMaxWidth: 328 } },
    { layout: { contentSurface: "card" } },
    { unknown: true },
  ];
  expect(inputs).toHaveLength(11);
  for (const input of inputs) {
    const response = await runtime.request(
      new Request(`${TEST_ORIGIN}/api/rpc/account/updatePreferences`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ json: input }),
      }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ json: { code: "BAD_REQUEST" } });
  }
  for (const state of [USER_STATUS.DISABLED, USER_STATUS.DELETED]) {
    await runtime.db
      .update(users)
      .set(state === USER_STATUS.DISABLED ? { disabledAt: new Date() } : { deletedAt: new Date() })
      .where(eq(users.id, user.id));
    await expect(
      createRpcClient(runtime.request, { cookie }).account.updatePreferences({ themeMode: "dark" }),
    ).rejects.toMatchObject({
      code: state === USER_STATUS.DISABLED ? "ACCOUNT_DISABLED" : "UNAUTHORIZED",
    });
  }
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
});

it("does not silently replace invalid persisted layout fields with defaults", async () => {
  const { user, cookie } = await signIn();
  await runtime.db
    .insert(userPreferences)
    .values({ userId: user.id, layout: { tabStyle: "invalid" } });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
  });
  expect(log).toHaveBeenCalledOnce();
  expect(
    await runtime.db.query.userPreferences.findFirst({
      columns: { layout: true },
      where: { userId: user.id },
    }),
  ).toStrictEqual({ layout: { tabStyle: "invalid" } });
});

it("preserves new option and Form leaves across concurrent first writes and returns complete acknowledgements", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const defaults = await client.account.me();
  await Promise.all([
    client.account.updatePreferences({
      infoColor: "#7c3aed",
      isInfoFollowingPrimary: false,
      form: { hasColon: false },
    }),
    client.account.updatePreferences({
      themeProfile: "native-desk",
      fontSize: 20,
      form: { labelWidth: 112 },
    }),
    client.account.updatePreferences({ layout: { tabHeight: 28, isFooterVisible: true } }),
    client.account.updateLocale({ locale: "zh-CN" }),
  ]);
  const expected = {
    ...defaults,
    locale: "zh-CN",
    appearance: {
      ...defaults.appearance,
      infoColor: "#7c3aed",
      isInfoFollowingPrimary: false,
      themeProfile: "native-desk",
      fontSize: 20,
      form: { hasColon: false, labelWidth: 112 },
      layout: { ...defaults.appearance.layout, tabHeight: 28, isFooterVisible: true },
    },
  };
  await expect(client.account.me()).resolves.toStrictEqual(expected);
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toHaveLength(1);
  const saved = await client.account.updatePreferences({
    fontSize: null,
    layout: { tabHeight: null },
  });
  expect(saved).toStrictEqual({
    ...expected,
    appearance: {
      ...expected.appearance,
      fontSize: null,
      layout: { ...expected.appearance.layout, tabHeight: null },
    },
  });
  await expect(client.account.updateLocale({ locale: "en" })).resolves.toStrictEqual({
    ...saved,
    locale: "en",
  });
});

it("rejects malformed known stored appearance/Form values without deleting unknown or known data", async () => {
  const { user, cookie } = await signIn();
  const client = createRpcClient(runtime.request, { cookie });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const invalidOptions = [
    { themeProfile: "removed-profile", retiredTheme: "legacy" },
    { formHasColon: null, retiredTheme: "legacy" },
  ];
  expect(invalidOptions).toHaveLength(2);
  await runtime.db.insert(userPreferences).values({ userId: user.id });
  for (const appearanceOptions of invalidOptions) {
    await runtime.db
      .update(userPreferences)
      .set({ appearanceOptions })
      .where(eq(userPreferences.userId, user.id));
    await expect(client.account.me()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    const stored = await runtime.db.query.userPreferences.findFirst({
      columns: { appearanceOptions: true },
      where: { userId: user.id },
    });
    expect(stored?.appearanceOptions).toStrictEqual(appearanceOptions);
  }
  expect(log).toHaveBeenCalledTimes(2);
});

it("projects unknown stored layout keys away while keeping subsequent preference and locale saves usable", async () => {
  const { user, cookie } = await signIn();
  await runtime.db.insert(userPreferences).values({
    userId: user.id,
    layout: { tabs: false, retiredSidebarMode: "legacy" },
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const client = createRpcClient(runtime.request, { cookie });
  const initial = await client.account.me();
  expect(initial.appearance.layout).toStrictEqual({
    ...appearanceSchema.parse({}).layout,
    tabs: false,
  });
  const changed = await client.account.updatePreferences({
    themeMode: "dark",
    layout: { breadcrumb: false },
  });
  expect(changed.appearance).toStrictEqual({
    ...initial.appearance,
    themeMode: "dark",
    layout: { ...initial.appearance.layout, breadcrumb: false },
  });
  await expect(client.account.updateLocale({ locale: "zh-CN" })).resolves.toStrictEqual({
    ...changed,
    locale: "zh-CN",
  });
  expect(
    await runtime.db.query.userPreferences.findFirst({
      columns: { layout: true },
      where: { userId: user.id },
    }),
  ).toStrictEqual({ layout: { tabs: false, breadcrumb: false, retiredSidebarMode: "legacy" } });
  expect(log).not.toHaveBeenCalled();
});
