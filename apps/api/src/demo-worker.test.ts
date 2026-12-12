import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { Pool } from "pg";
import { expect, inject, test } from "vite-plus/test";

import { DEMO_EMAIL, DEMO_PASSWORD } from "#/infra/auth/constants/demo-identity.constants.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { seedDemo } from "#/infra/db/seeds/demo.seed.ts";
import { buildDemoWorkerArtifact, readWorkerModules } from "#test/build.ts";
import { createTestDatabase } from "#test/database.ts";
import { createDemoTestAuth, getDemoTestBindings, registerDemoTestTemplates } from "#test/demo.ts";
import {
  createAuthRequest,
  createRpcClient,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";

test("the default Worker bundle fails closed and serves only Demo reads with a real session", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const pool = new Pool({ connectionString: database.url });
  const directory = await mkdtemp(join(tmpdir(), "tenon-demo-worker-"));
  let worker: Miniflare | undefined;
  try {
    const db = createDb(pool);
    const demo = createDemoTestAuth(db, database.url);
    await registerDemoTestTemplates(db);
    await seedDemo(db, (await demo.auth.$context).password);
    await buildDemoWorkerArtifact(directory);
    const rootPath = join(directory, "worker");
    const modules = await readWorkerModules(rootPath);
    const { DATABASE_URL, DEMO_ACTOR_ID, ...bindings } = getDemoTestBindings(database.url);
    const options = {
      rootPath,
      host: "127.0.0.1",
      port: 0,
      modules,
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      hyperdrives: { HYPERDRIVE: DATABASE_URL },
    };
    worker = new Miniflare(convertV4MiniflareOptions({ ...options, bindings }));
    const unavailable = await worker.dispatchFetch(`${TEST_ORIGIN}/api/health`);
    expect(unavailable.status).toBe(500);
    expect(await unavailable.json()).toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    await worker.dispose();

    worker = new Miniflare(
      convertV4MiniflareOptions({ ...options, bindings: { ...bindings, DEMO_ACTOR_ID } }),
    );
    const current = worker;
    async function dispatch(request: Request) {
      const response = await current.dispatchFetch(request.url, {
        method: request.method,
        headers: [...request.headers],
        body: request.body ? await request.arrayBuffer() : undefined,
      });
      return new Response(await response.arrayBuffer(), {
        status: response.status,
        headers: [...response.headers],
      });
    }
    const health = await dispatch(new Request(`${TEST_ORIGIN}/api/health`));
    expect(await health.json()).toStrictEqual({ version: "demo-test", commit: "demo-commit" });
    const login = await dispatch(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: DEMO_EMAIL, password: DEMO_PASSWORD },
        { "x-real-ip": "203.0.113.30" },
      ),
    );
    expect(login.status).toBe(200);
    const cookie = getSessionCookie(login);
    const client = createRpcClient(dispatch, { cookie });
    expect(await client.account.me()).toMatchObject({
      id: DEMO_ACTOR_ID,
      isSuperAdmin: false,
      lastSignInAt: null,
    });
    expect((await client.user.list({ pageSize: 1 })).pagination.hasNextPage).toBe(true);
    await expect(client.account.updateProfile({ name: "Must not save" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect((await dispatch(createAuthRequest("/api/webhooks/resend", {}, { cookie }))).status).toBe(
      404,
    );
    expect(
      (await dispatch(createAuthRequest("/api/auth/revoke-other-sessions", {}, { cookie }))).status,
    ).toBe(404);
  } finally {
    try {
      await worker?.dispose();
      await pool.end();
    } finally {
      await rm(directory, { recursive: true, force: true });
      await database.drop();
    }
  }
}, 60_000);
