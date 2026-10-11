import { randomInt } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { asc, eq, sql } from "drizzle-orm";
import type { ExecutionContext } from "hono";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { WorkerdStructuredLog } from "miniflare";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vite-plus/test";

import { rateLimits, users } from "#/infra/db/schema/auth.table.ts";
import { AUTH_RESPONSE_CASES, readAuthResponse } from "#test/auth-observation.ts";
import { buildArtifact, readWorkerModules } from "#test/build.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { userSearchConfig } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";
import { appearanceSchema } from "@tenon/contracts/schemas";

import workerEntry from "./worker.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let worker: Miniflare | undefined;
let bundleDirectory: string | undefined;
const workerLogs: WorkerdStructuredLog[] = [];

beforeAll(async () => {
  runtime = createTestRuntime();
  bundleDirectory = await mkdtemp(join(tmpdir(), "tenon-worker-"));
  await buildArtifact("build", "--outDir", bundleDirectory);
  const { DATABASE_URL, ...bindings } = runtime.config;
  worker = new Miniflare(
    convertV4MiniflareOptions({
      // Miniflare 5 must resolve the temporary bundle inside its module root.
      rootPath: join(bundleDirectory, "worker"),
      host: "127.0.0.1",
      port: 0,
      modules: await readWorkerModules(join(bundleDirectory, "worker")),
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      hyperdrives: { HYPERDRIVE: DATABASE_URL },
      bindings,
      handleStructuredLogs: (log) => workerLogs.push(log),
    }),
  );
  await worker.ready;
});

afterAll(async () => {
  try {
    await worker?.dispose();
  } finally {
    try {
      await runtime?.pool.end();
    } finally {
      if (bundleDirectory) {
        await rm(bundleDirectory, { recursive: true, force: true });
      }
    }
  }
});

async function requestWorker(request: Request): Promise<Response> {
  if (!worker) {
    throw new Error("Worker is not initialized");
  }
  const response = await worker.dispatchFetch(request.url, {
    method: request.method,
    headers: [...request.headers],
    body: request.body ? await request.arrayBuffer() : undefined,
  });
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers],
  });
}

test("the Vite+ Worker bundle serves health and enforces its HTTP and session boundaries", async () => {
  const health = await requestWorker(
    new Request(`${TEST_ORIGIN}/api/health`, {
      headers: { "x-request-id": "worker-valid-id" },
    }),
  );
  expect(health.status).toBe(200);
  expect(health.headers.get("x-request-id")).toBe("worker-valid-id");
  expect(await health.json()).toStrictEqual({ version: "test", commit: "test" });
  await expect(createRpcClient(requestWorker).account.me()).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
  const getRpc = await requestWorker(new Request(`${TEST_ORIGIN}/api/rpc/account/me`));
  expect(getRpc.status).toBe(405);
  expect(getRpc.headers.get("allow")).toBe("POST");
  const admin = await requestWorker(createAuthRequest("/api/auth/admin/create-user", {}));
  expect(admin.status).toBe(404);
});

test("the Worker error boundary keeps validated request ids correlated with safe logs", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const context = {
    waitUntil: vi.fn<ExecutionContext["waitUntil"]>(),
    passThroughOnException: vi.fn<ExecutionContext["passThroughOnException"]>(),
    props: {},
  };
  for (const incoming of ["worker-error-id", "", "a".repeat(129), "invalid/id"]) {
    log.mockClear();
    const response = await workerEntry.fetch(
      new Request(`${TEST_ORIGIN}/api/auth/reset-password/private-path?token=private-query`, {
        headers: { "x-request-id": incoming },
      }),
      {
        ...runtime.config,
        HYPERDRIVE: { connectionString: runtime.config.DATABASE_URL },
        BETTER_AUTH_SECRET: "",
      },
      context,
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
    const generatedId = expect.stringMatching(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(requestId).toEqual(incoming === "worker-error-id" ? incoming : generatedId);
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0]?.[0];
    if (typeof line !== "string") {
      throw new Error("Expected a structured log");
    }
    expect(JSON.parse(line)).toStrictEqual({
      timestamp: expect.any(String),
      level: "error",
      msg: "Worker request failed",
      requestId,
      service: "tenon-api",
      runtime: "worker",
      phase: "configuration",
      error: {
        type: "TenonInternalException",
        code: "INTERNAL_SERVER_ERROR",
        kind: "internal",
        message: "Invalid API configuration: BETTER_AUTH_SECRET",
        stack: expect.any(String),
        causes: [{ type: "ZodError", message: expect.any(String), stack: expect.any(String) }],
      },
    });
    expect(line).not.toContain("private-");
  }
  expect(context.waitUntil).not.toHaveBeenCalled();
});

test("the Worker entry reports database failures with release context and keeps responses when cleanup fails", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const cleanups: Promise<unknown>[] = [];
  const context = {
    waitUntil: vi.fn<ExecutionContext["waitUntil"]>((promise) => {
      cleanups.push(promise);
    }),
    passThroughOnException: vi.fn<ExecutionContext["passThroughOnException"]>(),
    props: {},
  };
  const env = { ...runtime.config, HYPERDRIVE: { connectionString: runtime.config.DATABASE_URL } };

  const unreachable = await workerEntry.fetch(
    new Request(`${TEST_ORIGIN}/api/health`, { headers: { "x-request-id": "worker-database" } }),
    { ...env, HYPERDRIVE: { connectionString: "postgresql://test:test@127.0.0.1:1/test" } },
    context,
  );
  await Promise.all(cleanups);
  expect(unreachable.status).toBe(500);
  expect(log).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({
    requestId: "worker-database",
    msg: "Worker request failed",
    phase: "database",
    environment: "test",
    version: "test",
    commit: "test",
    error: { type: "TenonInternalException", causes: [{ type: "Error" }] },
  });

  log.mockClear();
  cleanups.length = 0;
  // Only the Worker's cleanup call fails; the captured connection is closed for real afterwards.
  const connect = vi.spyOn(Client.prototype, "connect");
  vi.spyOn(Client.prototype, "end").mockRejectedValueOnce(new Error("cleanup failed"));
  const healthy = await workerEntry.fetch(
    new Request(`${TEST_ORIGIN}/api/health`, { headers: { "x-request-id": "worker-cleanup" } }),
    env,
    context,
  );
  expect(healthy.status).toBe(200);
  expect(await healthy.json()).toStrictEqual({ version: "test", commit: "test" });
  await Promise.all(cleanups);
  expect(log).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({
    requestId: "worker-cleanup",
    msg: "Database connection cleanup failed",
    phase: "cleanup",
    error: { type: "Error", message: "cleanup failed" },
  });
  expect(connect.mock.contexts).toHaveLength(1);
  const client = connect.mock.contexts[0];
  if (!(client instanceof Client)) {
    throw new Error("Expected the Worker's database client");
  }
  await client.end();
});

test("passwords and sessions work from Node to workerd and back after a self-service password change", async () => {
  const email = `worker-${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const newPassword = crypto.randomUUID();
  const headers = { "x-real-ip": `198.18.${randomInt(256)}.${randomInt(1, 255)}` };
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Worker test" },
  });

  const signIn = await requestWorker(
    createAuthRequest("/api/auth/sign-in/email", { email, password }, headers),
  );
  expect(signIn.status).toBe(200);
  const cookie = getSessionCookie(signIn);
  expect(cookie).not.toBe("");
  const expectedUser = {
    id: user.id,
    email,
    name: user.name,
    isSuperAdmin: false,
    isPasswordSetupRequired: false,
    appearance: appearanceSchema.parse({}),
    locale: "en",
    permissions: [],
  };
  await expect(createRpcClient(requestWorker, { cookie }).account.me()).resolves.toStrictEqual(
    expectedUser,
  );

  const localized = await createRpcClient(requestWorker, { cookie }).account.updateLocale({
    locale: "zh-CN",
  });
  expect(localized).toStrictEqual({ ...expectedUser, locale: "zh-CN" });
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).resolves.toStrictEqual(
    localized,
  );
  expectedUser.locale = "zh-CN";
  const appearance = await createRpcClient(requestWorker, { cookie }).account.updatePreferences({
    themeMode: "dark",
    brandColor: "#0d9488",
    themeProfile: "enterprise-grid",
    fontSize: null,
    radius: 0,
    isInfoFollowingPrimary: false,
    infoColor: "#7c3aed",
    form: { size: "medium", hasColon: false },
    layout: { tabs: false },
  });
  expectedUser.appearance = {
    ...expectedUser.appearance,
    themeMode: "dark",
    brandColor: "#0d9488",
    themeProfile: "enterprise-grid",
    fontSize: null,
    radius: 0,
    isInfoFollowingPrimary: false,
    infoColor: "#7c3aed",
    form: { size: "medium", hasColon: false },
    layout: { ...expectedUser.appearance.layout, tabs: false },
  };
  expect(appearance).toStrictEqual(expectedUser);
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).resolves.toStrictEqual(
    expectedUser,
  );

  const cleared = await createRpcClient(requestWorker, { cookie }).account.updatePreferences({
    form: { size: null },
  });
  expectedUser.appearance.form = { hasColon: false };
  expect(cleared).toStrictEqual(expectedUser);
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).resolves.toStrictEqual(
    expectedUser,
  );
  await expect(
    createRpcClient(requestWorker, { cookie }).account.updatePreferences({
      isWatermarkEnabled: true,
      watermarkText: "",
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(createRpcClient(runtime.request, { cookie }).account.me()).resolves.toStrictEqual(
    expectedUser,
  );

  const badPassword = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password: "incorrect-password" },
      headers,
    ),
  );
  expect(badPassword.status).toBe(401);

  const changed = await requestWorker(
    createAuthRequest(
      "/api/auth/change-password",
      { currentPassword: password, newPassword },
      { ...headers, cookie },
    ),
  );
  expect(changed.status).toBe(200);
  const nodeSignIn = await runtime.request(
    createAuthRequest("/api/auth/sign-in/email", { email, password: newPassword }, headers),
  );
  expect(nodeSignIn.status).toBe(200);
  const nodeCookie = getSessionCookie(nodeSignIn);
  expect(nodeCookie).not.toBe("");
  await expect(
    createRpcClient(requestWorker, { cookie: nodeCookie }).account.me(),
  ).resolves.toStrictEqual(expectedUser);
});

test("workerd directly admits pending account reads and setup but denies business operations before setup", async () => {
  const password = crypto.randomUUID();
  const newPassword = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@example.test`,
      name: "Pending Worker administrator",
      password,
      data: { isSuperAdmin: true, isPasswordSetupRequired: true },
    },
  });
  const signedIn = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "198.18.12.1" },
    ),
  );
  expect(signedIn.status).toBe(200);
  const cookie = getSessionCookie(signedIn);
  let lastStatus: number | undefined;
  const workerPending = createRpcClient(
    async (request) => {
      const response = await requestWorker(request);
      lastStatus = response.status;
      return response;
    },
    { cookie },
  );
  await expect(workerPending.account.me()).resolves.toMatchObject({
    id: user.id,
    isSuperAdmin: true,
    isPasswordSetupRequired: true,
  });
  await expect(workerPending.user.list({})).rejects.toMatchObject({
    code: "PASSWORD_SETUP_REQUIRED",
    data: { tenon: { codeNumber: 11002 } },
  });
  expect(lastStatus).toBe(403);
  await expect(workerPending.account.updateLocale({ locale: "zh-CN" })).rejects.toMatchObject({
    code: "PASSWORD_SETUP_REQUIRED",
  });
  expect(lastStatus).toBe(403);
  expect(
    await runtime.db.query.userPreferences.findFirst({ where: { userId: user.id } }),
  ).toBeUndefined();
  const anotherSession = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "198.18.12.2" },
    ),
  );
  expect(anotherSession.status).toBe(200);
  const otherCookie = getSessionCookie(anotherSession);

  // Completion runs inside the bundled Worker; the calling cookie survives in both runtimes.
  await expect(
    workerPending.account.completePasswordSetup({ newPassword }),
  ).resolves.toBeUndefined();
  for (const request of [requestWorker, runtime.request]) {
    await expect(createRpcClient(request, { cookie }).account.me()).resolves.toMatchObject({
      id: user.id,
      isPasswordSetupRequired: false,
    });
    await expect(
      createRpcClient(request, { cookie: otherCookie }).account.me(),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  }
  await expect(workerPending.user.list({ q: user.email })).resolves.toMatchObject({
    items: [{ id: user.id }],
  });
  const oldPassword = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "198.18.12.3" },
    ),
  );
  expect(oldPassword.status).toBe(401);
  const newSignIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password: newPassword },
      { "x-real-ip": "198.18.12.4" },
    ),
  );
  expect(newSignIn.status).toBe(200);
});

test("user management in the real workerd bundle shares credentials, sessions, lists and audit writes with Node", async () => {
  const adminPassword = crypto.randomUUID();
  const { user: admin } = await runtime.auth.api.createUser({
    body: {
      email: crypto.randomUUID() + "@example.test",
      password: adminPassword,
      name: "Worker administrator",
      data: { isSuperAdmin: true },
    },
  });
  const adminSignIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: admin.email, password: adminPassword },
      { "x-real-ip": "198.18.10.1" },
    ),
  );
  expect(adminSignIn.status).toBe(200);
  const cookie = getSessionCookie(adminSignIn);
  const workerAdmin = createRpcClient(requestWorker, { cookie });
  const nodeAdmin = createRpcClient(runtime.request, { cookie });
  const email = crypto.randomUUID() + "@example.test";
  const password = crypto.randomUUID();
  const deprecatedInput = await requestWorker(
    new Request(`${TEST_ORIGIN}/api/rpc/user/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        json: {
          name: "Legacy worker request",
          email: crypto.randomUUID() + "@example.test",
          password,
          sendSetupEmail: true,
        },
      }),
    }),
  );
  expect(deprecatedInput.status).toBe(400);
  await expect(deprecatedInput.json()).resolves.toMatchObject({ json: { code: "BAD_REQUEST" } });
  const created = await workerAdmin.user.create({ name: "Worker-created member", email, password });
  expect(created).toStrictEqual({ userId: expect.any(String) });
  const nodeSignIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "198.18.10.2" },
    ),
  );
  expect(nodeSignIn.status).toBe(200);
  const nodeMember = createRpcClient(runtime.request, { cookie: getSessionCookie(nodeSignIn) });
  await expect(nodeMember.account.me()).resolves.toStrictEqual({
    id: created.userId,
    email,
    name: "Worker-created member",
    isSuperAdmin: false,
    isPasswordSetupRequired: true,
    locale: "en",
    appearance: appearanceSchema.parse({}),
    permissions: [],
  });
  const page = await workerAdmin.user.list({
    q: email,
    filter: {
      combinator: "and",
      rules: [{ field: "status", operator: "=", value: "password-setup-required" }],
    },
    page: 999,
    pageSize: 1,
  });
  expect(page.items).toStrictEqual([
    {
      id: created.userId,
      email,
      name: "Worker-created member",
      status: "password-setup-required",
      isSuperAdmin: false,
      roles: [],
      createdAt: expect.any(String),
    },
  ]);
  expect(page.pagination).toStrictEqual({
    page: 1,
    pageSize: 1,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });

  const prefix = crypto.randomUUID();
  const cursorTargets = await runtime.db
    .insert(users)
    .values([
      {
        name: prefix + " Alice",
        email: `${crypto.randomUUID()}@worker-cursor.test`,
        createdAt: sql`'2026-10-04T00:00:00.000001Z'::timestamptz`,
      },
      {
        name: prefix + " Deleted",
        email: `${crypto.randomUUID()}@worker-cursor.test`,
        deletedAt: new Date(),
        disabledAt: new Date(),
        isPasswordSetupRequired: true,
        createdAt: sql`'2026-10-04T00:00:00.000002Z'::timestamptz`,
      },
    ])
    .returning({ id: users.id });
  const filter = userSearchConfig.input.parse({
    filter: {
      combinator: "or",
      rules: [
        { field: "status", operator: "in", value: ["deleted"] },
        { field: "name", operator: "contains", value: "Alice" },
      ],
    },
  }).filter;
  const first = userSearchConfig.cursorOutput.parse(
    await workerAdmin.user.list({
      pagination: "cursor",
      q: prefix,
      filter,
      sort: "createdAt",
      pageSize: 1,
    }),
  );
  const second = userSearchConfig.cursorOutput.parse(
    await workerAdmin.user.list({
      pagination: "cursor",
      q: prefix,
      filter,
      sort: "createdAt",
      pageSize: 1,
      after: first.pagination.endCursor ?? undefined,
    }),
  );
  expect(first.items.map((item) => item.id)).toStrictEqual([cursorTargets[0]?.id]);
  expect(second.items.map((item) => ({ id: item.id, status: item.status }))).toStrictEqual([
    { id: cursorTargets[1]?.id, status: "deleted" },
  ]);
  expect(second.pagination.hasPreviousPage).toBe(true);
  expect(first.items[0]?.createdAt).toBe(second.items[0]?.createdAt);
  const previous = userSearchConfig.cursorOutput.parse(
    await workerAdmin.user.list({
      pagination: "cursor",
      q: prefix,
      filter,
      sort: "createdAt",
      pageSize: 1,
      before: second.pagination.startCursor ?? undefined,
    }),
  );
  expect(previous.items.map((item) => item.id)).toStrictEqual([cursorTargets[0]?.id]);
  const offset = userSearchConfig.offsetOutput.parse(
    await workerAdmin.user.list({ pagination: "offset", q: prefix, filter }),
  );
  expect(offset.pagination.total).toBe(2);
  const invalidMode = await requestWorker(
    new Request(`${TEST_ORIGIN}/api/rpc/user/list`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ json: { pagination: "cursor", page: 1 } }),
    }),
  );
  expect(invalidMode.status).toBe(400);

  const finalPassword = crypto.randomUUID();
  await nodeMember.account.completePasswordSetup({ newPassword: finalPassword });
  const workerSignIn = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password: finalPassword },
      { "x-real-ip": "198.18.10.3" },
    ),
  );
  expect(workerSignIn.status).toBe(200);
  const workerCookie = getSessionCookie(workerSignIn);
  await expect(
    createRpcClient(runtime.request, { cookie: workerCookie }).account.me(),
  ).resolves.toMatchObject({ id: created.userId, isPasswordSetupRequired: false });

  const replacement = crypto.randomUUID();
  await nodeAdmin.user.resetPassword({ userId: created.userId, newPassword: replacement });
  await expect(
    createRpcClient(requestWorker, { cookie: workerCookie }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const resetSignIn = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password: replacement },
      { "x-real-ip": "198.18.10.4" },
    ),
  );
  expect(resetSignIn.status).toBe(200);
  const resetCookie = getSessionCookie(resetSignIn);
  await expect(
    createRpcClient(runtime.request, { cookie: resetCookie }).account.me(),
  ).resolves.toMatchObject({ id: created.userId, isPasswordSetupRequired: true });
  await workerAdmin.user.disable({ userId: created.userId });
  await expect(
    createRpcClient(runtime.request, { cookie: resetCookie }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await workerAdmin.user.enable({ userId: created.userId });
  await expect(
    createRpcClient(requestWorker, { cookie: resetCookie }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { action: true, outcome: true },
      where: { targetId: created.userId },
      orderBy: (table) => [asc(table.occurredAt), asc(table.id)],
    }),
  ).toStrictEqual([
    { action: "user.create", outcome: "success" },
    { action: "user.resetPassword", outcome: "success" },
    { action: "user.disable", outcome: "success" },
    { action: "user.enable", outcome: "success" },
  ]);
  const history = await workerAdmin.auditLog.list({
    pagination: "cursor",
    targetId: created.userId,
    pageSize: 3,
  });
  expect(
    history.items.map((item) => ({
      action: item.action,
      actorId: item.actorId,
      target: item.target,
    })),
  ).toStrictEqual(
    ["user.enable", "user.disable", "user.resetPassword"].map((action) => ({
      action,
      actorId: admin.id,
      target: { type: "user", name: "Worker-created member", email, deleted: false },
    })),
  );
  expect(history.pagination.hasNextPage).toBe(true);
  expect(history.pagination.hasPreviousPage).toBe(false);
});

test("role writes in workerd change the next permission decision with the same cookie in both runtimes", async () => {
  const adminPassword = crypto.randomUUID();
  const { user: admin } = await runtime.auth.api.createUser({
    body: {
      name: "Role Worker admin",
      email: `${crypto.randomUUID()}@example.test`,
      password: adminPassword,
      data: { isSuperAdmin: true },
    },
  });
  const signedAdmin = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: admin.email, password: adminPassword },
      { "x-real-ip": "198.18.11.1" },
    ),
  );
  expect(signedAdmin.status).toBe(200);
  const workerAdmin = createRpcClient(requestWorker, { cookie: getSessionCookie(signedAdmin) });
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Role Worker member", email: `${crypto.randomUUID()}@example.test`, password },
  });
  const signedMember = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "198.18.11.2" },
    ),
  );
  expect(signedMember.status).toBe(200);
  const cookie = getSessionCookie(signedMember);
  const workerMember = createRpcClient(requestWorker, { cookie });
  const nodeMember = createRpcClient(runtime.request, { cookie });
  await expect(workerMember.role.list({})).rejects.toMatchObject({ code: "FORBIDDEN" });
  const key = crypto.randomUUID();
  const role = await workerAdmin.role.create({
    key,
    name: { en: key, "zh-CN": "中文" + key },
    permissions: [PERMISSION.ROLE.READ],
  });
  expect(role).toStrictEqual({ roleId: expect.any(String) });
  await workerAdmin.user.setRoles({ userId: user.id, roleIds: [role.roleId] });
  expect((await workerMember.account.me()).permissions).toStrictEqual(["role.read"]);
  expect((await nodeMember.account.me()).permissions).toStrictEqual(["role.read"]);
  expect((await workerMember.role.list({ q: key })).items[0]).toMatchObject({
    id: role.roleId,
    permissions: ["role.read"],
    memberCount: 1,
  });
  expect((await workerAdmin.role.list({ q: "中文" + key })).items[0]?.name).toStrictEqual({
    en: key,
    "zh-CN": "中文" + key,
  });
  for (const pagination of ["offset", "cursor"] as const) {
    expect(
      (await workerAdmin.user.list({ q: user.email, pagination })).items[0]?.roles,
    ).toStrictEqual([{ id: role.roleId, key, name: { en: key, "zh-CN": "中文" + key } }]);
  }
  await workerAdmin.role.update({
    roleId: role.roleId,
    name: { en: "Changed-" + key },
    permissions: ["role.read"],
  });
  expect((await nodeMember.role.list({ q: key })).items[0]?.name).toStrictEqual({
    en: "Changed-" + key,
    "zh-CN": "中文" + key,
  });
  await workerAdmin.role.update({
    roleId: role.roleId,
    name: { "zh-CN": null },
    permissions: ["role.read"],
  });
  expect((await workerMember.role.list({ q: key })).items[0]?.name).toStrictEqual({
    en: "Changed-" + key,
  });
  expect((await workerAdmin.role.list({ q: "中文" + key })).items).toStrictEqual([]);
  await expect(workerMember.role.delete({ roleId: role.roleId })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await workerAdmin.role.update({
    roleId: role.roleId,
    name: {},
    permissions: [],
  });
  await expect(workerMember.role.list({ q: key })).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect((await nodeMember.account.me()).permissions).toStrictEqual([]);
});

test("workerd persists rate-limit timestamps and enforces exhaustion, expiry, and increment", async () => {
  const ip = `198.19.${randomInt(256)}.${randomInt(1, 255)}`;
  const key = `${ip}|/get-session`;
  const getSession = () =>
    requestWorker(createAuthRequest("/api/auth/get-session", undefined, { "x-real-ip": ip }));
  const started = Date.now();

  expect((await getSession()).status).toBe(200);
  const created = await runtime.db.query.rateLimits.findFirst({ where: { key } });
  expect(created?.count).toBe(1);
  expect(created?.lastRequest).toBeGreaterThanOrEqual(started);
  expect(created?.lastRequest).toBeLessThanOrEqual(Date.now());

  await runtime.db
    .update(rateLimits)
    .set({ count: 1000, lastRequest: Date.now() })
    .where(eq(rateLimits.key, key));
  const exhausted = await getSession();
  expect(exhausted.status).toBe(429);
  const retryAfter = Number(exhausted.headers.get("x-retry-after"));
  expect(Number.isFinite(retryAfter)).toBe(true);
  expect(retryAfter).toBeGreaterThan(0);
  expect((await runtime.db.query.rateLimits.findFirst({ where: { key } }))?.count).toBe(1000);

  await runtime.db
    .update(rateLimits)
    .set({ lastRequest: Date.now() - 3600000 })
    .where(eq(rateLimits.key, key));
  expect((await getSession()).status).toBe(200);
  const reset = await runtime.db.query.rateLimits.findFirst({ where: { key } });
  expect(reset?.count).toBe(1);
  expect(reset?.lastRequest).toBeGreaterThanOrEqual(started);
  expect(reset?.lastRequest).toBeLessThanOrEqual(Date.now());
  expect((await getSession()).status).toBe(200);
  expect((await runtime.db.query.rateLimits.findFirst({ where: { key } }))?.count).toBe(2);
});

test("concurrent workerd failures keep each DTO and diagnostic tied to its own request", async () => {
  const email = `worker-fault-${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Fault test" },
  });
  const signIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "198.19.200.1" },
    ),
  );
  const cookie = getSessionCookie(signIn);
  expect(cookie).not.toBe("");
  const { users } = await import("#/infra/db/schema/auth.table.ts");
  await runtime.db
    .update(users)
    .set({ email: "invalid-output-private" })
    .where(eq(users.id, user.id));
  workerLogs.length = 0;
  const requestIds = Array.from({ length: 8 }, (_, i) => `worker-fault-${i}`);
  await Promise.all(
    requestIds.map(async (requestId) => {
      const client = createRpcClient(
        async (request) => {
          const response = await requestWorker(request);
          expect(response.status).toBe(500);
          expect(response.headers.get("x-request-id")).toBe(requestId);
          return response;
        },
        { cookie, "x-request-id": requestId },
      );
      await expect(client.account.me()).rejects.toMatchObject({
        data: {
          tenon: {
            code: "INTERNAL_SERVER_ERROR",
            codeNumber: 10007,
            kind: "internal",
            message: "Internal server error.",
            requestId,
          },
        },
      });
    }),
  );
  await expect.poll(() => workerLogs.length).toBe(8);
  for (const requestId of requestIds) {
    const matches = workerLogs.filter((log) => log.message.includes(`"requestId":"${requestId}"`));
    expect(matches).toHaveLength(1);
    const line = matches[0]?.message;
    if (!line) {
      throw new Error("Expected Worker diagnostic");
    }
    expect(line.split("\n")).toHaveLength(1);
    expect(JSON.parse(line)).toMatchObject({
      service: "tenon-api",
      runtime: "worker",
      environment: "test",
      version: "test",
      commit: "test",
      requestId,
      timestamp: expect.any(String),
      level: "error",
      operation: "account.me",
      error: {
        type: "TenonInternalException",
        code: "INTERNAL_SERVER_ERROR",
        kind: "internal",
        stack: expect.any(String),
        causes: [
          { type: "ORPCError", message: "Output validation failed", stack: expect.any(String) },
          {
            type: "ValidationError",
            message: "Output validation failed",
            stack: expect.any(String),
          },
        ],
      },
    });
    expect(line).not.toContain("invalid-output-private");
    expect(line).not.toContain(cookie);
  }
});

test("the real workerd bundle returns configuration failures before release context exists", async () => {
  if (!bundleDirectory) {
    throw new Error("Worker bundle not initialized");
  }
  const logs: WorkerdStructuredLog[] = [];
  const { DATABASE_URL, ...bindings } = runtime.config;
  const invalidWorker = new Miniflare(
    convertV4MiniflareOptions({
      rootPath: join(bundleDirectory, "worker"),
      host: "127.0.0.1",
      port: 0,
      modules: await readWorkerModules(join(bundleDirectory, "worker")),
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      hyperdrives: { HYPERDRIVE: DATABASE_URL },
      bindings: { ...bindings, BETTER_AUTH_SECRET: "" },
      handleStructuredLogs: (log) => logs.push(log),
    }),
  );
  try {
    const response = await invalidWorker.dispatchFetch(`${TEST_ORIGIN}/api/health`, {
      headers: { "x-request-id": "bad-config-worker" },
    });
    expect(response.status).toBe(500);
    expect(response.headers.get("x-request-id")).toBe("bad-config-worker");
    await expect(response.json()).resolves.toStrictEqual({
      code: "INTERNAL_SERVER_ERROR",
      codeNumber: 10007,
      kind: "internal",
      message: "Internal server error.",
      requestId: "bad-config-worker",
    });
    await expect.poll(() => logs.length).toBe(1);
    const line = logs[0]?.message;
    if (!line) {
      throw new Error("Expected configuration diagnostic");
    }
    const record = JSON.parse(line);
    expect(record).toMatchObject({
      requestId: "bad-config-worker",
      service: "tenon-api",
      runtime: "worker",
      phase: "configuration",
      error: {
        type: "TenonInternalException",
        message: "Invalid API configuration: BETTER_AUTH_SECRET",
        stack: expect.any(String),
      },
    });
    expect(record).not.toHaveProperty("version");
    expect(record).not.toHaveProperty("commit");
    expect(record).not.toHaveProperty("environment");
  } finally {
    await invalidWorker.dispose();
  }
});

test("workerd observes native Auth callbacks, preconverted responses and outer failures without changing the protocol", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tenon-auth-observation-"));
  let authWorker: Miniflare | undefined;
  const logs: WorkerdStructuredLog[] = [];
  try {
    await buildArtifact(
      "build",
      "--config",
      "test/auth-observation.config.ts",
      "--outDir",
      directory,
    );
    const { DATABASE_URL, ...bindings } = runtime.config;
    authWorker = new Miniflare(
      convertV4MiniflareOptions({
        rootPath: join(directory, "worker"),
        host: "127.0.0.1",
        port: 0,
        modules: await readWorkerModules(join(directory, "worker")),
        compatibilityDate: "2026-10-01",
        compatibilityFlags: ["nodejs_compat"],
        hyperdrives: { HYPERDRIVE: DATABASE_URL },
        bindings,
        handleStructuredLogs: (log) => logs.push(log),
      }),
    );
    expect(AUTH_RESPONSE_CASES).toHaveLength(8);
    for (const [scenario, status] of AUTH_RESPONSE_CASES) {
      const headers = { "x-request-id": `native-worker-${scenario}` };
      const url = `${TEST_ORIGIN}/api/auth/observation/${scenario}`;
      const before = await readAuthResponse(
        await authWorker.dispatchFetch(url, {
          redirect: "manual",
          headers: { ...headers, "x-fixture-baseline": "true" },
        }),
      );
      const response = await authWorker.dispatchFetch(url, { redirect: "manual", headers });
      expect(response.headers.get("x-request-id")).toBe(headers["x-request-id"]);
      const after = await readAuthResponse(response);
      expect(before.status).toBe(status);
      expect(after).toStrictEqual(before);
    }
    // Three app diagnostics plus the control SDK's single uncorrelated unknown-error output.
    await expect.poll(() => logs.length).toBe(4);
    expect(logs.filter((log) => log.message.startsWith("{"))).toHaveLength(3);
    logs.length = 0;
    const worker = authWorker;
    await Promise.all(
      Array.from({ length: 12 }, async (_, index) => {
        const requestId = `auth-worker-${index}`;
        const scenario = index % 2 === 0 ? "unexpected" : "callback-error";
        const response = await worker.dispatchFetch(
          `${TEST_ORIGIN}/api/auth/observation/${scenario}`,
          { headers: { "x-request-id": requestId } },
        );
        expect(response.status).toBe(500);
        expect(response.headers.get("x-request-id")).toBe(requestId);
        const body = await response.text();
        expect(body ? JSON.parse(body) : null).toStrictEqual(
          scenario === "unexpected"
            ? null
            : {
                code: "FIXTURE_INTERNAL",
                message: `fixture-api-${requestId}`,
              },
        );
      }),
    );
    await expect.poll(() => logs.length).toBe(12);
    for (let index = 0; index < 12; index++) {
      const requestId = `auth-worker-${index}`;
      const matched = logs.filter((log) => log.message.includes(`"requestId":"${requestId}"`));
      expect(matched).toHaveLength(1);
      const line = matched[0]?.message;
      if (!line) {
        throw new Error("Expected workerd auth diagnostic");
      }
      expect(line.split("\n")).toHaveLength(1);
      expect(JSON.parse(line)).toMatchObject({
        requestId,
        runtime: "worker",
        path: "/api/auth/*",
        phase: index % 2 === 0 ? "auth.handler" : "auth.callback",
        error: {
          message: `${index % 2 === 0 ? "fixture-error" : "fixture-api"}-${requestId}`,
          causes: [{ message: `fixture-cause-${requestId}` }],
        },
      });
    }
    logs.length = 0;
    const outerCases = ["on-request", "initialization"] as const;
    expect(outerCases).toHaveLength(2);
    for (const scenario of outerCases) {
      const response = await worker.dispatchFetch(
        `${TEST_ORIGIN}/api/auth/observation/${scenario}`,
        { headers: { "x-request-id": `auth-worker-${scenario}` } },
      );
      expect(response.status).toBe(500);
      expect(response.statusText).toBe("Internal Server Error");
      expect(await response.text()).toBe("");
      expect(response.headers.get("x-request-id")).toBe(`auth-worker-${scenario}`);
    }
    await expect.poll(() => logs.length).toBe(2);
    for (const log of logs) {
      expect(JSON.parse(log.message)).toMatchObject({
        runtime: "worker",
        phase: "auth.handler",
        error: { type: "Error", causes: [{ type: "Error" }] },
      });
    }
    logs.length = 0;
    // A raw error that Better Auth gives only to its logger joins the request's single record.
    const libraryFailure = await worker.dispatchFetch(
      `${TEST_ORIGIN}/api/auth/observation/library-error`,
      { headers: { "x-request-id": "auth-worker-library-error" } },
    );
    expect(libraryFailure.status).toBe(500);
    await expect.poll(() => logs.length).toBe(1);
    expect(JSON.parse(logs[0]?.message ?? "")).toMatchObject({
      requestId: "auth-worker-library-error",
      runtime: "worker",
      phase: "auth.response",
      libraryError: {
        message: "fixture-error-auth-worker-library-error",
        causes: [{ message: "fixture-cause-auth-worker-library-error" }],
      },
    });
    logs.length = 0;
    const httpFailure = await worker.dispatchFetch(`${TEST_ORIGIN}/test/http-non-error`, {
      headers: { "x-request-id": "worker-http-non-error" },
    });
    expect(httpFailure.status).toBe(500);
    expect(httpFailure.headers.get("x-request-id")).toBe("worker-http-non-error");
    await expect(httpFailure.json()).resolves.toStrictEqual({
      code: "INTERNAL_SERVER_ERROR",
      codeNumber: 10007,
      kind: "internal",
      message: "Internal server error.",
      requestId: "worker-http-non-error",
    });
    await expect.poll(() => logs.length).toBe(1);
    const httpLog = logs[0]?.message;
    if (!httpLog) {
      throw new Error("Expected a workerd HTTP diagnostic");
    }
    expect(JSON.parse(httpLog)).toMatchObject({
      requestId: "worker-http-non-error",
      runtime: "worker",
      msg: "Unexpected HTTP error",
      path: "/test/http-non-error",
      error: {
        type: "TenonInternalException",
        causes: [{ type: "string", message: "worker-http-string-fault" }],
      },
    });
  } finally {
    try {
      await authWorker?.dispose();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}, 30000);
