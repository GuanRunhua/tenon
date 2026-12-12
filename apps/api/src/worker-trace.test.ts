import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ExecutionContext } from "hono";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { WorkerdStructuredLog } from "miniflare";
import { Client } from "pg";
import { expect, it, vi } from "vite-plus/test";

import { buildArtifact, readWorkerModules } from "#test/build.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";

import workerEntry from "./worker.ts";

const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
const TRACEPARENT = `00-${TRACE_ID}-00f067aa0ba902b7-01`;

it("shares one trace ID between the Worker entry's diagnostics and the app's lines", async () => {
  const runtime = createTestRuntime({ passwordHasher: "scrypt" });
  const lines: string[] = [];
  for (const level of ["error", "info"] as const) {
    vi.spyOn(console, level).mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
  }
  const cleanups: Promise<unknown>[] = [];
  const context = {
    waitUntil: vi.fn<ExecutionContext["waitUntil"]>((promise) => {
      cleanups.push(promise);
    }),
    passThroughOnException: vi.fn<ExecutionContext["passThroughOnException"]>(),
    props: {},
  };
  const env = {
    ...runtime.config,
    LOG_LEVEL: "info",
    HYPERDRIVE: { connectionString: runtime.config.DATABASE_URL },
  };
  // Only the Worker's cleanup call fails, so the Worker writes its own line after the app's.
  const connect = vi.spyOn(Client.prototype, "connect");
  const end = vi.spyOn(Client.prototype, "end");
  try {
    for (const traceparent of [undefined, TRACEPARENT.toUpperCase(), TRACEPARENT]) {
      lines.length = 0;
      cleanups.length = 0;
      end.mockRejectedValueOnce(new Error("cleanup failed"));
      const response = await workerEntry.fetch(
        new Request(`${TEST_ORIGIN}/api/health`, {
          headers: { "x-request-id": "worker-trace", ...(traceparent && { traceparent }) },
        }),
        env,
        context,
      );
      expect(response.status).toBe(200);
      await Promise.all(cleanups);
      const records = lines.map((line) => JSON.parse(line));
      expect(records.map((record) => record.msg)).toStrictEqual([
        "Request completed",
        "Database connection cleanup failed",
      ]);
      const traceId = records[0]?.trace_id;
      expect(traceId).toMatch(/^[\da-f]{32}$/);
      expect(traceId === TRACE_ID).toBe(traceparent === TRACEPARENT);
      expect(records[1]?.trace_id).toBe(traceId);
    }
  } finally {
    for (const client of connect.mock.contexts) {
      if (client instanceof Client) {
        await client.end();
      }
    }
    await runtime.pool.end();
  }
});

it("writes the access line with the procedure, actor and incoming trace inside workerd", async () => {
  const runtime = createTestRuntime({ passwordHasher: "scrypt" });
  const directory = await mkdtemp(join(tmpdir(), "tenon-trace-worker-"));
  const logs: WorkerdStructuredLog[] = [];
  let worker: Miniflare | undefined;
  try {
    await buildArtifact("build", "--outDir", directory);
    const { DATABASE_URL, ...bindings } = runtime.config;
    const started = new Miniflare(
      convertV4MiniflareOptions({
        rootPath: join(directory, "worker"),
        host: "127.0.0.1",
        port: 0,
        modules: await readWorkerModules(join(directory, "worker")),
        compatibilityDate: "2026-10-01",
        compatibilityFlags: ["nodejs_compat"],
        hyperdrives: { HYPERDRIVE: DATABASE_URL },
        bindings: { ...bindings, LOG_LEVEL: "info" },
        handleStructuredLogs: (log) => logs.push(log),
      }),
    );
    worker = started;
    await started.ready;
    const password = crypto.randomUUID();
    const { user } = await runtime.auth.api.createUser({
      body: { email: `${crypto.randomUUID()}@example.test`, password, name: "Worker access" },
    });
    const signedIn = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: user.email, password },
        { "x-real-ip": "198.18.90.1" },
      ),
    );
    expect(signedIn.status).toBe(200);
    const client = createRpcClient(
      async (request) => {
        const response = await started.dispatchFetch(request.url, {
          method: request.method,
          headers: [...request.headers],
          body: await request.arrayBuffer(),
        });
        return new Response(await response.arrayBuffer(), {
          status: response.status,
          headers: [...response.headers],
        });
      },
      {
        cookie: getSessionCookie(signedIn),
        "x-real-ip": "2001:db8:1234:5678::5",
        "x-request-id": "workerd-access",
        traceparent: TRACEPARENT,
      },
    );
    expect((await client.account.me()).id).toBe(user.id);
    const access = () =>
      logs
        .filter((log) => log.message.includes('"msg":"Request completed"'))
        .map((log) => JSON.parse(log.message));
    await expect.poll(() => access().length).toBe(1);
    expect(access()[0]).toMatchObject({
      requestId: "workerd-access",
      trace_id: TRACE_ID,
      runtime: "worker",
      method: "POST",
      route: "account.me",
      status: 200,
      durationMs: expect.any(Number),
      userId: user.id,
      ipPrefix: "2001:db8:1234::/48",
    });
  } finally {
    await worker?.dispose();
    await runtime.pool.end();
    await rm(directory, { recursive: true, force: true });
  }
}, 30000);
