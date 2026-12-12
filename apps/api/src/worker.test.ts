import { randomInt } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { eq, sql } from "drizzle-orm";
import type { ExecutionContext } from "hono";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { WorkerdStructuredLog } from "miniflare";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vite-plus/test";

import { rateLimits, users } from "#/infra/db/schema/auth.table.ts";
import { AUTH_RESPONSE_CASES, readAuthResponse } from "#test/auth-observation.ts";
import { buildArtifact, readWorkerModules } from "#test/build.ts";
import { seedEmailMessage } from "#test/email-message.ts";
import { registerPasskey, requestPasskeyAuth, signInWithPasskey } from "#test/passkey.ts";
import {
  createResendEvent,
  RESEND_WEBHOOK_SECRET,
  signResendWebhook,
} from "#test/resend-webhook.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { createTotpCode } from "#test/two-factor.ts";
import { INITIAL_EDIT_VERSION, userSearchConfig } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";

import workerEntry from "./worker.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let worker: Miniflare | undefined;
let bundleDirectory: string | undefined;
const workerLogs: WorkerdStructuredLog[] = [];

beforeAll(async () => {
  runtime = createTestRuntime({ passwordHasher: "scrypt" });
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

test("the Worker entry reports configuration and database failures and keeps responses when cleanup fails", async () => {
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

  // Configuration fails before any connection exists, so no cleanup is scheduled.
  const misconfigured = await workerEntry.fetch(
    new Request(`${TEST_ORIGIN}/api/health`, { headers: { "x-request-id": "worker-config" } }),
    { ...env, BETTER_AUTH_SECRET: "" },
    context,
  );
  expect(misconfigured.status).toBe(500);
  expect(log).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toStrictEqual({
    timestamp: expect.any(String),
    level: "error",
    msg: "Worker request failed",
    requestId: "worker-config",
    trace_id: expect.stringMatching(/^[\da-f]{32}$/),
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
  expect(context.waitUntil).not.toHaveBeenCalled();
  log.mockClear();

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

test("passwords, sessions and a preference save work from Node to workerd and back after a self-service password change", async () => {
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
  const workerClient = createRpcClient(requestWorker, { cookie });
  const nodeClient = createRpcClient(runtime.request, { cookie });
  expect((await workerClient.account.me()).id).toBe(user.id);
  expect((await workerClient.account.updateLocale({ locale: "zh-CN" })).locale).toBe("zh-CN");
  const saved = await workerClient.account.updatePreferences({
    themeMode: "dark",
    tokens: { colors: { primary: "#0d9488" } },
  });
  expect(saved.preferences.themeMode).toBe("dark");
  const nodeRead = await nodeClient.account.me();
  expect(nodeRead.locale).toBe("zh-CN");
  expect(nodeRead.preferences).toStrictEqual(saved.preferences);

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
  expect((await createRpcClient(requestWorker, { cookie: nodeCookie }).account.me()).id).toBe(
    user.id,
  );
});

test("workerd admits pending account reads and completes setup, keeping the calling session in both runtimes", async () => {
  const password = crypto.randomUUID();
  const newPassword = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@example.test`,
      name: "Pending Worker member",
      password,
      data: { isPasswordSetupRequired: true },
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
  const workerPending = createRpcClient(requestWorker, { cookie });
  await expect(workerPending.account.me()).resolves.toMatchObject({
    id: user.id,
    isPasswordSetupRequired: true,
  });
  const anotherSession = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "198.18.12.2" },
    ),
  );
  expect(anotherSession.status).toBe(200);
  const otherCookie = getSessionCookie(anotherSession);

  // Completion hashes inside the bundled Worker; the calling cookie survives in both runtimes.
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
  const newSignIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password: newPassword },
      { "x-real-ip": "198.18.12.4" },
    ),
  );
  expect(newSignIn.status).toBe(200);
});

test("user and role management in the real workerd bundle share credentials, sessions, grants, lists and audit writes with Node", async () => {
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
  const creation = createRpcClient(requestWorker, {
    cookie,
    "idempotency-key": crypto.randomUUID(),
  });
  const createInput = { name: "Worker-created member", email, password };
  const created = await creation.user.create(createInput);
  await expect(creation.user.create(createInput)).resolves.toStrictEqual(created);
  const nodeSignIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "198.18.10.2" },
    ),
  );
  expect(nodeSignIn.status).toBe(200);
  const memberCookie = getSessionCookie(nodeSignIn);
  const nodeMember = createRpcClient(runtime.request, { cookie: memberCookie });
  await expect(nodeMember.account.me()).resolves.toMatchObject({
    id: created.userId,
    isPasswordSetupRequired: true,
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
  expect(page.items.map(({ id, status }) => ({ id, status }))).toStrictEqual([
    { id: created.userId, status: "password-setup-required" },
  ]);

  // A role written in workerd changes the next permission decision with the same cookie in both runtimes.
  const key = crypto.randomUUID();
  const role = await workerAdmin.role.create({
    key,
    name: { en: key },
    permissions: [PERMISSION.ROLE.READ],
  });
  await workerAdmin.user.setRoles({
    userId: created.userId,
    roleIds: [role.roleId],
    version: INITIAL_EDIT_VERSION,
  });
  expect((await nodeMember.account.me()).permissions).toStrictEqual(["role.read"]);
  expect(
    (await createRpcClient(requestWorker, { cookie: memberCookie }).account.me()).permissions,
  ).toStrictEqual(["role.read"]);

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
  const actions = [
    "user.enable",
    "user.disable",
    "user.resetPassword",
    "user.setRoles",
    "user.create",
  ] as const;
  const history = await workerAdmin.auditLog.list({
    pagination: "cursor",
    targetId: created.userId,
    filter: {
      combinator: "and",
      rules: [{ field: "action", operator: "in", value: [...actions] }],
    },
    pageSize: actions.length,
  });
  expect(history.items.map(({ action, actorId }) => ({ action, actorId }))).toStrictEqual(
    actions.map((action) => ({ action, actorId: admin.id })),
  );
  expect(history.items[0]?.target).toStrictEqual({
    type: "user",
    name: "Worker-created member",
    email,
    isDeleted: false,
  });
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

test("the real workerd bundle returns configuration failures with valid or generated request IDs before release context exists", async () => {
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
  const generatedId = expect.stringMatching(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  const incomingIds = ["bad-config-worker", "", "a".repeat(129), "invalid/id"];
  expect(incomingIds).toHaveLength(4);
  try {
    for (const incoming of incomingIds) {
      logs.length = 0;
      const response = await invalidWorker.dispatchFetch(
        `${TEST_ORIGIN}/api/auth/reset-password/private-path?token=private-query`,
        { headers: { "x-request-id": incoming } },
      );
      expect(response.status).toBe(500);
      const requestId = response.headers.get("x-request-id");
      expect(requestId).toEqual(incoming === "bad-config-worker" ? incoming : generatedId);
      await expect(response.json()).resolves.toStrictEqual({
        code: "INTERNAL_SERVER_ERROR",
        codeNumber: 10007,
        kind: "internal",
        message: "Internal server error.",
        requestId,
      });
      await expect.poll(() => logs.length).toBe(1);
      const line = logs[0]?.message;
      if (!line) {
        throw new Error("Expected configuration diagnostic");
      }
      const record = JSON.parse(line);
      expect(record).toMatchObject({
        requestId,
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
      expect(line).not.toContain("private-");
    }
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

test("the real Worker walks nullable sign-in timestamps through NULL and microsecond ties by cursor", async () => {
  const email = `${crypto.randomUUID()}@nullable-worker.test`;
  const password = crypto.randomUUID();
  await runtime.auth.api.createUser({
    body: { email, password, name: "Nullable reader", data: { isSuperAdmin: true } },
  });
  const cookie = getSessionCookie(
    await requestWorker(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email, password },
        { "x-real-ip": "198.18.40.1" },
      ),
    ),
  );
  const client = createRpcClient(requestWorker, { cookie });
  const prefix = `Nullable-${crypto.randomUUID()}`;
  const instants = [
    null,
    null,
    "2026-10-14T00:00:00.123455Z",
    "2026-10-14T00:00:00.123456Z",
    "2026-10-14T00:00:00.123456Z",
  ];
  const ids = Array.from({ length: 5 }, () => crypto.randomUUID()).sort();
  await runtime.db.insert(users).values(
    instants.map((instant, index) => ({
      id: ids[index],
      name: prefix,
      email: `${crypto.randomUUID()}@nullable-worker.test`,
      lastSignInAt: instant === null ? null : sql`${instant}::timestamptz`,
    })),
  );
  const sort = "lastSignInAt";
  let page = userSearchConfig.cursorOutput.parse(
    await client.user.list({ pagination: "cursor", q: prefix, sort, pageSize: 1 }),
  );
  for (let index = 0; index < ids.length; index++) {
    expect(page.items.map(({ id }) => id)).toStrictEqual([ids[index]]);
    expect(page.items[0]).not.toHaveProperty("cursorValue");
    expect(page.pagination.hasPreviousPage).toBe(index > 0);
    expect(page.pagination.hasNextPage).toBe(index < ids.length - 1);
    if (index < ids.length - 1) {
      page = userSearchConfig.cursorOutput.parse(
        await client.user.list({
          pagination: "cursor",
          q: prefix,
          sort,
          pageSize: 1,
          after: page.pagination.endCursor ?? undefined,
        }),
      );
    }
  }
});

test("the real Worker owns profile and device RPCs and preserves native email stamps and password rotation", async () => {
  const email = `${crypto.randomUUID()}@account-worker.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Worker account" },
  });
  const before = await runtime.db.query.users.findFirst({ where: { id: user.id } });
  expect(before?.lastSignInAt).toBeNull();
  const first = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "198.18.41.1" },
    ),
  );
  expect(first.status).toBe(200);
  const cookie = getSessionCookie(first);
  const client = createRpcClient(requestWorker, { cookie, "x-request-id": "worker-self-rename" });
  const stamped = await runtime.db.query.users.findFirst({ where: { id: user.id } });
  expect(stamped?.lastSignInAt).toBeInstanceOf(Date);
  expect(stamped?.updatedAt).toStrictEqual(before?.updatedAt);
  await expect(client.account.updateProfile({ name: "Renamed Worker" })).resolves.toMatchObject({
    id: user.id,
    name: "Renamed Worker",
  });
  expect(
    await runtime.db.query.auditLogs.findMany({ where: { requestId: "worker-self-rename" } }),
  ).toMatchObject([
    { action: "user.update", actorId: user.id, targetId: user.id, outcome: "success" },
  ]);
  const second = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "198.18.41.2" },
    ),
  );
  const devices = await client.account.listSessions();
  expect(devices.items).toHaveLength(2);
  const current = devices.items.find(({ isCurrent }) => isCurrent);
  const other = devices.items.find(({ isCurrent }) => !isCurrent);
  if (!current || !other) {
    throw new Error("Expected current and other session");
  }
  await expect(client.account.revokeSession({ sessionId: other.id })).resolves.toBeUndefined();
  await expect(
    createRpcClient(runtime.request, { cookie: getSessionCookie(second) }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "198.18.41.3" },
    ),
  );
  await expect(client.account.revokeOtherSessions()).resolves.toBeUndefined();
  const rotated = await requestWorker(
    createAuthRequest(
      "/api/auth/change-password",
      {
        currentPassword: password,
        newPassword: "worker-replacement-password",
        revokeOtherSessions: true,
      },
      { cookie, "x-real-ip": "198.18.41.5" },
    ),
  );
  expect(rotated.status).toBe(200);
  const rotatedClient = createRpcClient(requestWorker, { cookie: getSessionCookie(rotated) });
  expect((await rotatedClient.account.me()).id).toBe(user.id);
  const replacement = (await rotatedClient.account.listSessions()).items;
  expect(replacement).toHaveLength(1);
  expect(replacement[0]?.id).not.toBe(current.id);
  expect(replacement[0]?.isCurrent).toBe(true);
  await expect(client.account.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const newLogin = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password: "worker-replacement-password" },
      { "x-real-ip": "198.18.41.6" },
    ),
  );
  expect(newLogin.status).toBe(200);
});

test("the real Worker awaits security audit/stamp, serves self history and rejects unaudited sign-in without a cookie", async () => {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email: `${crypto.randomUUID()}@example.test`, password, name: "Worker security" },
  });
  const headers = { "x-real-ip": "192.0.2.229", "user-agent": "Worker security browser" };
  const failed = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password: "incorrect-password" },
      { ...headers, "x-request-id": "worker-security-failure" },
    ),
  );
  expect(failed.status).toBe(401);
  const signedIn = await requestWorker(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { ...headers, "x-request-id": "worker-security-success" },
    ),
  );
  expect(signedIn.status).toBe(200);
  const cookie = getSessionCookie(signedIn);
  const rows = await runtime.db.query.auditLogs.findMany({
    where: { targetId: user.id },
    orderBy: { occurredAt: "asc" },
  });
  expect(rows).toMatchObject([
    {
      actorId: null,
      action: "user.signIn",
      outcome: "failure",
      requestId: "worker-security-failure",
      ipAddress: headers["x-real-ip"],
      userAgent: headers["user-agent"],
      details: {},
    },
    { actorId: user.id, outcome: "success", requestId: "worker-security-success", details: {} },
  ]);
  expect(
    (await createRpcClient(requestWorker, { cookie }).account.listSecurityActivity({})).items,
  ).toHaveLength(2);
  const stamp = (await runtime.db.query.users.findFirst({ where: { id: user.id } }))?.lastSignInAt;
  await runtime.pool.query(
    "alter table audit_logs add constraint worker_security_fault check(request_id <> 'worker-security-fault') not valid",
  );
  try {
    const rejected = await requestWorker(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: user.email, password },
        { ...headers, "x-request-id": "worker-security-fault" },
      ),
    );
    expect(rejected.status).toBe(500);
    expect(getSessionCookie(rejected)).toBe("");
    expect(await runtime.db.query.sessions.findMany({ where: { userId: user.id } })).toHaveLength(
      1,
    );
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: user.id } }))?.lastSignInAt,
    ).toStrictEqual(stamp);
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint worker_security_fault");
  }
});

test("the actual Worker bundle enrols TOTP and completes the second sign-in step", async () => {
  const email = `${crypto.randomUUID()}@worker-factor.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Worker factor" },
  });
  let ip = 1;
  const send = (path: string, body: unknown, cookie = "") =>
    requestWorker(
      createAuthRequest(`/api/auth${path}`, body, { cookie, "x-real-ip": `198.18.60.${ip++}` }),
    );
  const login = await send("/sign-in/email", { email, password });
  const cookie = getSessionCookie(login);
  const enabled = await send("/two-factor/enable", { password, method: "totp" }, cookie);
  expect(enabled.status).toBe(200);
  const data: { totpURI: string; backupCodes: string[] } = await enabled.json();
  const proof = await send(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    cookie,
  );
  expect(proof.status).toBe(200);
  const client = createRpcClient(requestWorker, { cookie: getSessionCookie(proof) });
  await expect(client.account.getTwoFactorStatus()).resolves.toStrictEqual({
    twoFactorEnabled: true,
    hasAuthenticator: true,
    backupCodesRemaining: 10,
  });
  const before = await runtime.db.query.users.findFirst({ where: { id: user.id } });
  const challenge = await send("/sign-in/email", { email, password });
  expect(await challenge.json()).toStrictEqual({
    twoFactorRedirect: true,
    twoFactorMethods: ["totp"],
  });
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: user.id } }))?.lastSignInAt,
  ).toStrictEqual(before?.lastSignInAt);
  const completed = await send(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    getSessionCookie(challenge),
  );
  expect(completed.status).toBe(200);
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: user.id } }))?.lastSignInAt?.getTime(),
  ).toBeGreaterThan(before?.lastSignInAt?.getTime() ?? 0);
});

test("the actual Worker bundle delivers hashed email codes for enrolment and sign-in", async () => {
  if (!bundleDirectory) {
    throw new Error("Worker bundle is unavailable");
  }
  const logs: WorkerdStructuredLog[] = [];
  const { DATABASE_URL, ...bindings } = runtime.config;
  const emailWorker = new Miniflare(
    convertV4MiniflareOptions({
      rootPath: join(bundleDirectory, "worker"),
      host: "127.0.0.1",
      port: 0,
      modules: await readWorkerModules(join(bundleDirectory, "worker")),
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      hyperdrives: { HYPERDRIVE: DATABASE_URL },
      bindings: { ...bindings, EMAIL_PROVIDER: "log" },
      handleStructuredLogs: (log) => logs.push(log),
    }),
  );
  await emailWorker.ready;
  let ip = 1;
  let deliveryRequestId = "";
  const send = async (path: string, body: unknown, cookie = "") => {
    const requestId = crypto.randomUUID();
    if (path === "/two-factor/send-otp") {
      deliveryRequestId = requestId;
    }
    const incoming = createAuthRequest(`/api/auth${path}`, body, {
      cookie,
      "x-real-ip": `198.18.61.${ip++}`,
      "x-request-id": requestId,
    });
    const response = await emailWorker.dispatchFetch(incoming.url, {
      method: "POST",
      headers: [...incoming.headers],
      body: await incoming.arrayBuffer(),
    });
    return new Response(await response.arrayBuffer(), {
      status: response.status,
      headers: [...response.headers],
    });
  };
  const email = `${crypto.randomUUID()}@worker-email-factor.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Worker email factor" },
  });
  const deliveredCode = async () => {
    const deliveries = await runtime.db.query.emailMessages.findMany({
      columns: { recipient: true },
      where: { requestId: deliveryRequestId, templateKey: "auth.two-factor-code" },
    });
    expect(deliveries).toStrictEqual([{ recipient: email }]);
    const line = logs.findLast(
      (log) =>
        log.message.includes(deliveryRequestId) && log.message.includes('"msg":"Email message"'),
    );
    const message: unknown = line ? JSON.parse(line.message) : null;
    const code =
      message &&
      typeof message === "object" &&
      "text" in message &&
      typeof message.text === "string"
        ? message.text.match(/\b\d{6}\b/)?.[0]
        : undefined;
    if (!code) {
      throw new Error("Email code was not delivered");
    }
    return code;
  };
  try {
    const login = await send("/sign-in/email", { email, password });
    const cookie = getSessionCookie(login);
    const enabled = await send("/two-factor/enable", { password, method: "totp" }, cookie);
    expect(enabled.status).toBe(200);
    expect((await send("/two-factor/send-otp", {}, cookie)).status).toBe(200);
    await expect
      .poll(() =>
        logs.some(
          (log) =>
            log.message.includes(deliveryRequestId) &&
            log.message.includes('"msg":"Email message"'),
        ),
      )
      .toBe(true);
    const code = await deliveredCode();
    const stored = await runtime.db.query.verifications.findMany({
      where: { RAW: (table) => sql`${table.identifier} like ${`2fa-otp-${user.id}!%`}` },
    });
    expect(stored).toHaveLength(1);
    expect(stored.every((row) => !row.value.includes(code))).toBe(true);
    const proof = await send("/two-factor/verify-otp", { code }, cookie);
    expect(proof.status).toBe(200);
    expect(
      (await runtime.db.query.twoFactors.findFirst({ where: { userId: user.id } }))?.verified,
    ).toBe(false);
    const challenge = await send("/sign-in/email", { email, password });
    expect(await challenge.json()).toStrictEqual({
      twoFactorRedirect: true,
      twoFactorMethods: ["otp"],
    });
    const challengeCookie = getSessionCookie(challenge);
    logs.length = 0;
    expect((await send("/two-factor/send-otp", {}, challengeCookie)).status).toBe(200);
    await expect
      .poll(() =>
        logs.some(
          (log) =>
            log.message.includes(deliveryRequestId) &&
            log.message.includes('"msg":"Email message"'),
        ),
      )
      .toBe(true);
    const completed = await send(
      "/two-factor/verify-otp",
      { code: await deliveredCode() },
      challengeCookie,
    );
    expect(completed.status).toBe(200);
    await expect(
      createRpcClient(requestWorker, {
        cookie: getSessionCookie(completed),
      }).account.getTwoFactorStatus(),
    ).resolves.toStrictEqual({
      twoFactorEnabled: true,
      hasAuthenticator: false,
      backupCodesRemaining: 10,
    });
  } finally {
    await emailWorker.dispose();
  }
});

test("the real Worker bundle loads the passkey stack, registers a passkey and signs in with it", async () => {
  const options = await requestWorker(
    createAuthRequest("/api/auth/passkey/generate-authenticate-options"),
  );
  expect(options.status).toBe(200);
  expect(await options.json()).toMatchObject({ rpId: "localhost" });
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email: `${crypto.randomUUID()}@worker-passkey.test`, password, name: "Worker passkey" },
  });
  const signedIn = await requestPasskeyAuth(requestWorker, "/sign-in/email", {
    email: user.email,
    password,
  });
  expect(signedIn.status).toBe(200);
  const passkey = await registerPasskey(
    requestWorker,
    { cookie: getSessionCookie(signedIn), password },
    "Worker passkey",
  );
  const passkeySignIn = await signInWithPasskey(requestWorker, passkey);
  expect(passkeySignIn.status).toBe(200);
  const client = createRpcClient(requestWorker, { cookie: getSessionCookie(passkeySignIn) });
  expect((await client.account.listPasskeys()).items).toMatchObject([{ name: "Worker passkey" }]);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { action: true, outcome: true, details: true },
      where: { targetId: user.id },
      orderBy: { occurredAt: "asc" },
    }),
  ).toStrictEqual([
    { action: "user.signIn", outcome: "success", details: {} },
    { action: "user.addPasskey", outcome: "success", details: { passkeyName: "Worker passkey" } },
    { action: "user.signIn", outcome: "success", details: {} },
  ]);
});

test("the real Worker bundle verifies a Resend webhook signature and stores the delivery event", async () => {
  if (!bundleDirectory) {
    throw new Error("Worker bundle is unavailable");
  }
  const logs: WorkerdStructuredLog[] = [];
  const { DATABASE_URL, ...bindings } = runtime.config;
  const webhookWorker = new Miniflare(
    convertV4MiniflareOptions({
      rootPath: join(bundleDirectory, "worker"),
      host: "127.0.0.1",
      port: 0,
      modules: await readWorkerModules(join(bundleDirectory, "worker")),
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      hyperdrives: { HYPERDRIVE: DATABASE_URL },
      bindings: {
        ...bindings,
        EMAIL_PROVIDER: "resend",
        RESEND_API_KEY: "re_test",
        EMAIL_FROM: "test@example.test",
        RESEND_WEBHOOK_SECRET,
      },
      handleStructuredLogs: (log) => logs.push(log),
    }),
  );
  try {
    await webhookWorker.ready;
    const message = await seedEmailMessage(runtime.db);
    const body = createResendEvent("email.bounced", {
      tags: { email_message_id: message.id },
      bounce: { type: "Permanent", subType: "General", message: "Mailbox does not exist" },
    });
    const send = async (headers: Headers) => {
      const response = await webhookWorker.dispatchFetch(`${TEST_ORIGIN}/api/webhooks/resend`, {
        method: "POST",
        headers: [...headers],
        body,
      });
      await response.arrayBuffer();
      return response.status;
    };
    expect(await send(signResendWebhook(`${body} `))).toBe(400);
    expect(await send(signResendWebhook(body))).toBe(200);
    expect(
      await runtime.db.query.emailEvents.findMany({
        columns: { type: true, reasonType: true, reasonSubType: true, reason: true },
        where: { emailMessageId: message.id },
      }),
    ).toStrictEqual([
      {
        type: "bounced",
        reasonType: "Permanent",
        reasonSubType: "General",
        reason: "Mailbox does not exist",
      },
    ]);
    expect(logs.filter((log) => log.level === "error")).toStrictEqual([]);
  } finally {
    await webhookWorker.dispose();
  }
});
