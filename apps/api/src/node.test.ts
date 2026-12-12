import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vite-plus/test";

import type { Config } from "#/infra/config/schemas/config.schema.ts";
import { buildArtifact } from "#test/build.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";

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

// Starts one entry on an ephemeral port. `request` keeps the public origin in auth requests while
// forwarding HTTP to the listener; `onStderr` sees all stderr written so far.
function startNodeEntry(entry: string, config: Config, onStderr?: (stderr: string) => void) {
  const ready = Promise.withResolvers<number>();
  const child = spawn(
    process.execPath,
    ["--enable-source-maps", fileURLToPath(new URL(entry, import.meta.url))],
    {
      env: { ...config, PORT: "0", LOG_LEVEL: "info" },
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
    onStderr?.(stderr);
  });
  child.once("error", ready.reject);
  const exited = new Promise<number | null>((resolve) =>
    child.once("close", (status) => {
      ready.reject(new Error("Node exited before listening"));
      resolve(status);
    }),
  );
  return {
    exited,
    stderr: () => stderr,
    request: async (input: Request) => {
      const url = new URL(input.url);
      url.host = `127.0.0.1:${await ready.promise}`;
      return await fetch(new Request(url, input));
    },
    // Resolves with the exit status after a graceful shutdown.
    stop: async () => {
      child.kill("SIGTERM");
      return await exited;
    },
  };
}

// Source development and the exact production artifact must keep identical process behavior.
describe.each(NODE_ENTRIES)("Node entry %s", (entry) => {
  it("serves health, authenticates against PostgreSQL and drains after real requests", async () => {
    const runtime = createTestRuntime({ passwordHasher: "scrypt" });
    const node = startNodeEntry(entry, runtime.config);
    const { request } = node;
    try {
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
      // The child's session is the in-process runtime's session: both read the same account.
      expect((await createRpcClient(request, { cookie }).account.me()).id).toBe(user.id);
      expect((await createRpcClient(runtime.request, { cookie }).account.me()).id).toBe(user.id);

      const signedOut = await request(createAuthRequest("/api/auth/sign-out", {}, { cookie }));
      expect(signedOut.status).toBe(200);
      await expect(createRpcClient(request, { cookie }).account.me()).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    } finally {
      const status = await node.stop();
      await runtime.pool.end();
      expect(node.stderr()).toBe("");
      expect(status).toBe(0);
    }
  });

  it("keeps serving after PostgreSQL closes an idle pooled connection", async () => {
    const runtime = createTestRuntime({ passwordHasher: "scrypt" });
    // A unique application name lets the probe terminate only this child's connections.
    const applicationName = `tenon-idle-${crypto.randomUUID()}`;
    const databaseUrl = new URL(runtime.config.DATABASE_URL);
    databaseUrl.searchParams.set("application_name", applicationName);
    const logged = Promise.withResolvers<void>();
    const node = startNodeEntry(
      entry,
      { ...runtime.config, DATABASE_URL: databaseUrl.href },
      (stderr) => {
        if (stderr.includes('"msg":"Idle database connection failed"')) {
          logged.resolve();
        }
      },
    );
    const { request } = node;
    try {
      const email = `node-idle-${crypto.randomUUID()}@example.test`;
      const password = crypto.randomUUID();
      const { user } = await runtime.auth.api.createUser({
        body: { email, password, name: "Node idle" },
      });
      // Sign-in limits are stored in the database, so each entry needs its own address.
      const signIn = await request(
        createAuthRequest(
          "/api/auth/sign-in/email",
          { email, password },
          { "x-real-ip": `198.51.100.${240 + NODE_ENTRIES.indexOf(entry)}` },
        ),
      );
      expect(signIn.status).toBe(200);
      const terminated = await runtime.pool.query(
        "select pg_terminate_backend(pid) from pg_stat_activity where application_name = $1 and state = 'idle'",
        [applicationName],
      );
      expect(terminated.rowCount).toBeGreaterThan(0);
      // Without the pool's error listener the child exits instead of logging.
      expect(await Promise.race([logged.promise.then(() => "logged"), node.exited])).toBe("logged");
      const cookie = getSessionCookie(signIn);
      expect((await createRpcClient(request, { cookie }).account.me()).id).toBe(user.id);
    } finally {
      const status = await node.stop();
      await runtime.pool.end();
      expect(status).toBe(0);
    }
    for (const line of node.stderr().trim().split("\n")) {
      expect(JSON.parse(line)).toMatchObject({
        level: "error",
        msg: "Idle database connection failed",
        phase: "database",
        error: { message: expect.any(String) },
      });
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
