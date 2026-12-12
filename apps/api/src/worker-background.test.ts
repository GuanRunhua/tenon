import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { WorkerdStructuredLog } from "miniflare";
import { expect, it } from "vite-plus/test";

import { buildArtifact, readWorkerModules } from "#test/build.ts";
import { createAuthRequest, createTestRuntime } from "#test/runtime.ts";

it("returns a reset response while delivery runs and keeps the Worker client open for its final write", async () => {
  const runtime = createTestRuntime({ passwordHasher: "scrypt" });
  const directory = await mkdtemp(join(tmpdir(), "tenon-background-worker-"));
  const providerStarted = Promise.withResolvers<void>();
  const releaseProvider = Promise.withResolvers<void>();
  const logs: WorkerdStructuredLog[] = [];
  let worker: Miniflare | undefined;
  let responding: Promise<void> | undefined;
  try {
    await buildArtifact("build", "--outDir", directory);
    const { DATABASE_URL, ...bindings } = runtime.config;
    worker = new Miniflare(
      convertV4MiniflareOptions({
        rootPath: join(directory, "worker"),
        host: "127.0.0.1",
        port: 0,
        modules: await readWorkerModules(join(directory, "worker")),
        compatibilityDate: "2026-10-01",
        compatibilityFlags: ["nodejs_compat"],
        hyperdrives: { HYPERDRIVE: DATABASE_URL },
        bindings: {
          ...bindings,
          EMAIL_PROVIDER: "resend",
          RESEND_API_KEY: "re_test",
          EMAIL_FROM: "test@example.test",
        },
        handleStructuredLogs: (log) => logs.push(log),
        outboundService: async (request) => {
          expect(request.url).toBe("https://api.resend.com/emails");
          providerStarted.resolve();
          await releaseProvider.promise;
          return Response.json({ id: "slow-provider-message" });
        },
      }),
    );
    await worker.ready;
    const email = `worker-background-${crypto.randomUUID()}@example.test`;
    const { user } = await runtime.auth.api.createUser({
      body: { email, password: crypto.randomUUID(), name: "Background reset" },
    });
    const incoming = createAuthRequest(
      "/api/auth/request-password-reset",
      { email },
      {
        "x-request-id": "worker-background-reset",
        "x-real-ip": "198.18.77.1",
      },
    );
    let response: Response | undefined;
    responding = worker
      .dispatchFetch(incoming.url, {
        method: "POST",
        headers: [...incoming.headers],
        body: await incoming.arrayBuffer(),
      })
      .then(async (result) => {
        response = new Response(await result.arrayBuffer(), { status: result.status });
      });
    await providerStarted.promise;
    await expect.poll(() => response?.status, { timeout: 2000 }).toBe(200);
    expect(
      await runtime.db.query.emailMessages.findMany({
        columns: { status: true },
        where: { requestId: "worker-background-reset", userId: user.id },
      }),
    ).toStrictEqual([{ status: "sending" }]);
    releaseProvider.resolve();
    await responding;
    await expect
      .poll(
        async () =>
          await runtime.db.query.emailMessages.findMany({
            columns: { status: true, providerMessageId: true },
            where: { requestId: "worker-background-reset", userId: user.id },
          }),
      )
      .toStrictEqual([{ status: "sent", providerMessageId: "slow-provider-message" }]);
    expect(logs.filter((log) => log.level === "error")).toStrictEqual([]);
  } finally {
    releaseProvider.resolve();
    await responding;
    await worker?.dispose();
    await runtime.pool.end();
    await rm(directory, { recursive: true, force: true });
  }
}, 30000);
