import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { createCursorCodec } from "#/infra/list-query/utils/cursor-codec.util.ts";
import { buildArtifact } from "#test/build.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { userSearchConfig } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";

// These process probes fail before using the database but still require valid startup configuration.
const STARTUP_ENV = {
  APP_ENV: "test",
  DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
  BETTER_AUTH_URL: "http://localhost",
  BETTER_AUTH_SECRET: "test-only-startup-secret-at-least-32-characters",
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_VERSION: "test-version",
  APP_COMMIT: "test-commit",
  PORT: "0",
};

const NODE_ENTRIES = ["./node.ts", "../dist/node/node.mjs"];

it("keeps both development and production entrypoints covered", () => {
  expect(NODE_ENTRIES).toHaveLength(2);
});

beforeAll(async () => {
  await buildArtifact("pack");
});

// Source development and the exact production artifact must keep identical process behavior.
describe.each(NODE_ENTRIES)("Node entry %s", (entry) => {
  it("serves health, authenticates against PostgreSQL and drains after real requests", async () => {
    const runtime = createTestRuntime();
    const ready = Promise.withResolvers<number>();
    const child = spawn(
      process.execPath,
      ["--enable-source-maps", fileURLToPath(new URL(entry, import.meta.url))],
      {
        env: { ...runtime.config, PORT: "0", LOG_LEVEL: "info" },
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 10000,
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      const match = /"port":(\d+)/.exec(stdout);
      if (match?.[1]) {
        ready.resolve(Number(match[1]));
      }
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.once("error", ready.reject);
    const exited = new Promise<number | null>((resolve) =>
      child.once("close", (status) => {
        ready.reject(new Error("Node exited before listening"));
        resolve(status);
      }),
    );
    try {
      const port = await ready.promise;
      // Keep the original public origin in auth requests while forwarding HTTP to the ephemeral listener.
      const request = async (input: Request) => {
        const url = new URL(input.url);
        url.host = `127.0.0.1:${port}`;
        return await fetch(new Request(url, input));
      };
      const health = await request(new Request(`${TEST_ORIGIN}/api/health`));
      expect(health.status).toBe(200);
      await expect(health.json()).resolves.toStrictEqual({ version: "test", commit: "test" });
      await expect(createRpcClient(request).account.me()).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
      const email = `node-artifact-${crypto.randomUUID()}@example.test`;
      const password = crypto.randomUUID();
      const { user } = await runtime.auth.api.createUser({
        body: { email, password, name: "Node artifact" },
      });
      const signIn = await request(
        createAuthRequest("/api/auth/sign-in/email", { email, password }),
      );
      expect(signIn.status).toBe(200);
      const cookie = getSessionCookie(signIn);
      const activity = await createRpcClient(request, { cookie }).account.listSecurityActivity({});
      expect(activity.items).toMatchObject([
        { action: "user.signIn", outcome: "success", administratorName: null },
      ]);
      expect(cookie).not.toBe("");
      const expectedAccount = {
        id: user.id,
        email,
        name: user.name,
        isPasswordSetupRequired: false,
        isSuperAdmin: false,
        locale: "en",
        preferences: preferencesSchema.parse({}),
        lastSignInAt: expect.any(String),
        permissions: [],
      };
      await expect(createRpcClient(request, { cookie }).account.me()).resolves.toStrictEqual(
        expectedAccount,
      );
      await expect(
        createRpcClient(runtime.request, { cookie }).account.me(),
      ).resolves.toStrictEqual(expectedAccount);
      const preferenceClient = createRpcClient(request, { cookie });
      const preferences = await preferenceClient.account.updatePreferences({
        themePreset: "native-desk",
        form: { size: "medium", hasColon: false },
        tokens: {
          typography: { rootFontSizePx: 14 },
          radius: { basePx: 0 },
          colors: { info: "#d946ef" },
          colorPolicy: { isInfoFollowingPrimary: false },
        },
      });
      expect(preferences.preferences).toStrictEqual({
        ...expectedAccount.preferences,
        themePreset: "native-desk",
        form: { size: "medium", hasColon: false },
        tokens: {
          ...expectedAccount.preferences.tokens,
          typography: { ...expectedAccount.preferences.tokens.typography, rootFontSizePx: 14 },
          radius: { ...expectedAccount.preferences.tokens.radius, basePx: 0 },
          colors: { ...expectedAccount.preferences.tokens.colors, info: "#d946ef" },
          colorPolicy: {
            ...expectedAccount.preferences.tokens.colorPolicy,
            isInfoFollowingPrimary: false,
          },
        },
      });
      const cleared = await preferenceClient.account.updatePreferences({ form: { size: null } });
      expect(cleared.preferences.form).toStrictEqual({ hasColon: false });
      await expect(
        createRpcClient(runtime.request, { cookie }).account.me(),
      ).resolves.toStrictEqual(cleared);
      const adminEmail = `node-list-admin-${crypto.randomUUID()}@example.test`;
      await runtime.auth.api.createUser({
        body: { email: adminEmail, password, name: "List admin", data: { isSuperAdmin: true } },
      });
      const adminSignIn = await request(
        createAuthRequest(
          "/api/auth/sign-in/email",
          { email: adminEmail, password },
          { "x-real-ip": "198.18.11.1" },
        ),
      );
      expect(adminSignIn.status).toBe(200);
      const listClient = createRpcClient(request, { cookie: getSessionCookie(adminSignIn) });
      const roleKey = crypto.randomUUID();
      const roleName = { en: "Runtime-" + roleKey, "zh-CN": "运行-" + roleKey };
      const role = await listClient.role.create({ key: roleKey, name: roleName, permissions: [] });
      expect((await listClient.role.list({ q: roleName["zh-CN"] })).items[0]?.name).toStrictEqual(
        roleName,
      );
      await listClient.user.setRoles({ userId: user.id, roleIds: [role.roleId] });
      for (const pagination of ["offset", "cursor"] as const) {
        const summary = (await listClient.user.list({ q: email, pagination })).items[0]?.roles;
        expect(summary).toStrictEqual([{ id: role.roleId, key: roleKey, name: roleName }]);
      }
      await listClient.role.update({
        roleId: role.roleId,
        name: { en: "Renamed-" + roleKey },
        permissions: [],
      });
      expect((await listClient.role.list({ q: roleKey })).items[0]?.name).toStrictEqual({
        en: "Renamed-" + roleKey,
        "zh-CN": roleName["zh-CN"],
      });
      await listClient.role.update({
        roleId: role.roleId,
        name: { "zh-CN": null },
        permissions: [],
      });
      expect((await listClient.role.list({ q: roleKey })).items[0]?.name).toStrictEqual({
        en: "Renamed-" + roleKey,
      });
      const prefix = crypto.randomUUID();
      const inserted = await runtime.db
        .insert(users)
        .values([
          {
            name: prefix + " Twin",
            email: `${crypto.randomUUID()}@node-list.test`,
            createdAt: sql`'2026-10-04T00:00:00.000001Z'::timestamptz`,
          },
          {
            name: prefix + " Twin",
            email: `${crypto.randomUUID()}@node-list.test`,
            createdAt: sql`'2026-10-04T00:00:00.000002Z'::timestamptz`,
          },
        ])
        .returning({ id: users.id });
      const implicit = userSearchConfig.offsetOutput.parse(
        await listClient.user.list({ q: prefix, sort: "createdAt" }),
      );
      const explicit = userSearchConfig.offsetOutput.parse(
        await listClient.user.list({ pagination: "offset", q: prefix, sort: "createdAt" }),
      );
      expect(explicit).toStrictEqual(implicit);
      expect(implicit.items.map((item) => item.id)).toStrictEqual(inserted.map((item) => item.id));
      const first = userSearchConfig.cursorOutput.parse(
        await listClient.user.list({
          pagination: "cursor",
          q: prefix,
          sort: "createdAt",
          pageSize: 1,
        }),
      );
      expect(
        createCursorCodec("createdAt", users.createdAt).decode(
          first.pagination.endCursor ?? "",
          "after",
        ).value,
      ).toBe("2026-10-04T00:00:00.000001Z");
      const next = userSearchConfig.cursorOutput.parse(
        await listClient.user.list({
          pagination: "cursor",
          q: prefix,
          sort: "createdAt",
          pageSize: 1,
          after: first.pagination.endCursor ?? undefined,
        }),
      );
      expect(next.items.map((item) => item.id)).toStrictEqual([inserted[1]?.id]);
      expect(next.items[0]?.createdAt).toBe(first.items[0]?.createdAt);
      const previous = userSearchConfig.cursorOutput.parse(
        await listClient.user.list({
          pagination: "cursor",
          q: prefix,
          sort: "createdAt",
          pageSize: 1,
          before: next.pagination.startCursor ?? undefined,
        }),
      );
      expect(previous.items.map((item) => item.id)).toStrictEqual([inserted[0]?.id]);
      const empty = userSearchConfig.cursorOutput.parse(
        await listClient.user.list({
          pagination: "cursor",
          q: prefix,
          sort: "createdAt",
          after: next.pagination.endCursor ?? undefined,
        }),
      );
      expect(empty.items).toStrictEqual([]);
      expect(empty.pagination.startCursor).toBeNull();
      expect(empty.pagination.hasPreviousPage).toBe(true);
      const invalidMode = await request(
        new Request(`${TEST_ORIGIN}/api/rpc/user/list`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: getSessionCookie(adminSignIn) },
          body: JSON.stringify({ json: { pagination: "cursor", page: 1 } }),
        }),
      );
      expect(invalidMode.status).toBe(400);

      const signedOut = await request(createAuthRequest("/api/auth/sign-out", {}, { cookie }));
      expect(signedOut.status).toBe(200);
      await expect(createRpcClient(request, { cookie }).account.me()).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    } finally {
      child.kill("SIGTERM");
      const status = await exited;
      await runtime.pool.end();
      expect(stderr).toBe("");
      expect(status).toBe(0);
    }
  });

  it("exits on invalid startup configuration with one structured diagnostic before release context exists", () => {
    const result = spawnSync(
      process.execPath,
      ["--enable-source-maps", fileURLToPath(new URL(entry, import.meta.url))],
      {
        env: { APP_ENV: "test" },
        encoding: "utf8",
        timeout: 10000,
      },
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    const lines = result.stderr.trim().split("\n");
    expect(lines).toHaveLength(1);
    const line = lines[0];
    if (!line) {
      throw new Error("Expected startup diagnostic");
    }
    const record = JSON.parse(line);
    expect(record).toMatchObject({
      timestamp: expect.any(String),
      requestId: "startup",
      service: "tenon-api",
      runtime: "node",
      level: "error",
      msg: "API startup failed",
      phase: "configuration",
      error: {
        type: "TenonInternalException",
        code: "INTERNAL_SERVER_ERROR",
        kind: "internal",
        stack: expect.stringContaining("/src/infra/config/config.loader.ts:"),
      },
    });
    expect(record).not.toHaveProperty("environment");
    expect(record).not.toHaveProperty("version");
    expect(record).not.toHaveProperty("commit");
  });

  it("exits with one structured diagnostic when its port is already occupied", async () => {
    const reserved = createServer();
    await new Promise<void>((resolve) => reserved.listen(0, resolve));
    try {
      const address = reserved.address();
      if (!address || typeof address === "string") {
        throw new Error("Expected an assigned TCP port");
      }
      const result = spawnSync(
        process.execPath,
        ["--enable-source-maps", fileURLToPath(new URL(entry, import.meta.url))],
        {
          env: { ...STARTUP_ENV, PORT: String(address.port) },
          encoding: "utf8",
          timeout: 10000,
        },
      );
      expect(result.status).toBe(1);
      expect(result.stdout).toBe("");
      const lines = result.stderr.trim().split("\n");
      expect(lines).toHaveLength(1);
      const line = lines[0];
      if (!line) {
        throw new Error("Expected listener diagnostic");
      }
      expect(JSON.parse(line)).toMatchObject({
        timestamp: expect.any(String),
        requestId: "startup",
        service: "tenon-api",
        runtime: "node",
        environment: "test",
        version: "test-version",
        commit: "test-commit",
        level: "error",
        msg: "API listener failed",
        phase: "listener",
        error: {
          type: "Error",
          message: expect.stringContaining("EADDRINUSE"),
          stack: expect.any(String),
        },
      });
    } finally {
      await new Promise<void>((resolve, reject) => {
        reserved.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it("shuts down once when a second signal arrives while the first shutdown is draining", async () => {
    const result = await new Promise<{ status: number | null; stderr: string }>(
      (resolve, reject) => {
        // The preload turns one SIGTERM into SIGINT followed by SIGTERM, both before draining finishes.
        const child = spawn(
          process.execPath,
          [
            "--enable-source-maps",
            "--import=data:text/javascript,process.once('SIGTERM', () => process.emit('SIGINT'));",
            fileURLToPath(new URL(entry, import.meta.url)),
          ],
          { env: STARTUP_ENV, stdio: ["ignore", "pipe", "pipe"], timeout: 10000 },
        );
        if (!child.stdout || !child.stderr) {
          child.kill("SIGKILL");
          reject(new Error("Expected piped process output"));
          return;
        }
        let stdout = "";
        let stderr = "";
        let signalled = false;
        child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
          stdout += chunk;
          if (!signalled && stdout.includes('"msg":"API listening"')) {
            signalled = true;
            child.kill("SIGTERM");
          }
        });
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
          stderr += chunk;
        });
        child.once("error", reject);
        child.once("close", (status) => resolve({ status, stderr }));
      },
    );
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("records an uncaught process error once and exits instead of continuing to serve", async () => {
    const result = await new Promise<{ status: number | null; stdout: string; stderr: string }>(
      (resolve, reject) => {
        // The public Node preload and IPC APIs inject a fatal event after the real listener starts.
        const child = spawn(
          process.execPath,
          [
            "--enable-source-maps",
            "--import=data:text/javascript,process.on('message', () => { throw new Error('fatal process probe'); });",
            fileURLToPath(new URL(entry, import.meta.url)),
          ],
          { env: STARTUP_ENV, stdio: ["ignore", "pipe", "pipe", "ipc"], timeout: 10000 },
        );
        if (!child.stdout || !child.stderr) {
          child.kill("SIGKILL");
          reject(new Error("Expected piped process output"));
          return;
        }
        let stdout = "";
        let stderr = "";
        let triggered = false;
        child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
          stdout += chunk;
          if (!triggered && stdout.includes('"msg":"API listening"')) {
            triggered = true;
            child.send("trigger");
          }
        });
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
          stderr += chunk;
        });
        child.once("error", reject);
        child.once("close", (status) => resolve({ status, stdout, stderr }));
      },
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('"msg":"API listening"');
    const lines = result.stderr.trim().split("\n");
    expect(lines).toHaveLength(1);
    const line = lines[0];
    if (!line) {
      throw new Error("Expected process diagnostic");
    }
    expect(JSON.parse(line)).toMatchObject({
      timestamp: expect.any(String),
      requestId: "startup",
      service: "tenon-api",
      runtime: "node",
      environment: "test",
      version: "test-version",
      commit: "test-commit",
      level: "error",
      msg: "Uncaught API exception",
      phase: "process",
      error: { type: "Error", message: "fatal process probe", stack: expect.any(String) },
    });
  });
});
