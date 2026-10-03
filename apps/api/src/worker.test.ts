import { execFile } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { eq } from "drizzle-orm";
import type { ExecutionContext } from "hono";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { rateLimits } from "#/infra/db/schema/auth.table.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";

import workerEntry from "./worker.ts";

const API_DIRECTORY = fileURLToPath(new URL("../", import.meta.url));

let runtime: ReturnType<typeof createTestRuntime>;
let worker: Miniflare | undefined;
let bundleDirectory: string | undefined;

beforeAll(async () => {
  runtime = createTestRuntime();
  bundleDirectory = await mkdtemp(join(tmpdir(), "tenon-worker-"));
  await promisify(execFile)(
    process.execPath,
    [
      fileURLToPath(import.meta.resolve("wrangler")),
      "deploy",
      "--dry-run",
      "--outdir",
      bundleDirectory,
    ],
    {
      cwd: API_DIRECTORY,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      timeout: 30000,
    },
  );
  const { DATABASE_URL, ...bindings } = runtime.config;
  worker = new Miniflare(
    convertV4MiniflareOptions({
      // Miniflare 5 must resolve the temporary bundle inside its module root.
      rootPath: bundleDirectory,
      host: "127.0.0.1",
      port: 0,
      modules: true,
      scriptPath: join(bundleDirectory, "worker.js"),
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      hyperdrives: { HYPERDRIVE: DATABASE_URL },
      bindings,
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

test("the Wrangler bundle serves health and enforces its HTTP and session boundaries", async () => {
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
    await expect(response.json()).resolves.toStrictEqual({ error: "INTERNAL_SERVER_ERROR" });
    const requestId = response.headers.get("x-request-id");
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
      level: "error",
      msg: "Worker request failed",
      requestId,
      errorName: "Error",
      phase: "configuration",
    });
    expect(line).not.toContain("private-");
  }
  expect(context.waitUntil).not.toHaveBeenCalled();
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
    isPasswordSetupRequired: false,
    locale: "en",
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
