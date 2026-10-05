import { beforeAll, expect, it } from "vite-plus/test";

import { verifications } from "#/infra/db/schema/auth.table.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";

import { revokeAccountAccess } from "./account-access.util.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

// Real sign-in establishes the same persisted session that both auth and RPC resolve later.
async function createSignedInAccount(ip: string) {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Access member", email: `${crypto.randomUUID()}@example.test`, password },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": ip },
    ),
  );
  expect(response.status).toBe(200);
  return { user, password, cookie: getSessionCookie(response) };
}

it("revokes all target sessions and only that user's reset-password verifications", async () => {
  const target = await createSignedInAccount("192.0.2.236");
  const other = await createSignedInAccount("192.0.2.237");
  const secondSession = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: target.user.email, password: target.password },
      { "x-real-ip": "192.0.2.238" },
    ),
  );
  expect(secondSession.status).toBe(200);
  const token = crypto.randomUUID();
  const otherToken = crypto.randomUUID();
  const keepIdentifier = `email-verification:${crypto.randomUUID()}`;
  const similarIdentifier = `reset-password-other:${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 3_600_000);
  await runtime.db.insert(verifications).values([
    { identifier: `reset-password:${token}`, value: target.user.id, expiresAt },
    { identifier: `reset-password:${crypto.randomUUID()}`, value: target.user.id, expiresAt },
    { identifier: keepIdentifier, value: target.user.id, expiresAt },
    { identifier: similarIdentifier, value: target.user.id, expiresAt },
    { identifier: `reset-password:${otherToken}`, value: other.user.id, expiresAt },
  ]);
  expect(
    await runtime.db.query.sessions.findMany({
      columns: { id: true },
      where: { userId: target.user.id },
    }),
  ).toHaveLength(2);

  await runtime.db.transaction((tx) => revokeAccountAccess(tx, target.user.id));

  expect(
    await runtime.db.query.sessions.findMany({
      columns: { id: true },
      where: { userId: target.user.id },
    }),
  ).toStrictEqual([]);
  expect(
    await runtime.db.query.sessions.findMany({
      columns: { id: true },
      where: { userId: other.user.id },
    }),
  ).toHaveLength(1);
  expect(
    await runtime.db.query.verifications.findMany({
      columns: { id: true },
      where: { value: target.user.id },
    }),
  ).toHaveLength(2);
  expect(
    await runtime.db.query.verifications.findFirst({
      columns: { id: true },
      where: { identifier: keepIdentifier },
    }),
  ).toBeDefined();
  expect(
    await runtime.db.query.verifications.findFirst({
      columns: { id: true },
      where: { identifier: similarIdentifier },
    }),
  ).toBeDefined();
  expect(
    await runtime.db.query.verifications.findFirst({
      columns: { id: true },
      where: { identifier: `reset-password:${otherToken}` },
    }),
  ).toBeDefined();
  await expect(
    createRpcClient(runtime.request, { cookie: target.cookie }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await expect(
    createRpcClient(runtime.request, { cookie: getSessionCookie(secondSession) }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const reset = await runtime.request(
    createAuthRequest("/api/auth/reset-password", { token, newPassword: crypto.randomUUID() }),
  );
  expect(reset.status).toBe(400);
  await expect(reset.json()).resolves.toMatchObject({ code: "INVALID_TOKEN" });
});

it("restores sessions and reset verifications if the caller's transaction rolls back", async () => {
  const target = await createSignedInAccount("192.0.2.239");
  const identifier = `reset-password:${crypto.randomUUID()}`;
  await runtime.db
    .insert(verifications)
    .values({ identifier, value: target.user.id, expiresAt: new Date(Date.now() + 3_600_000) });
  const rejected = new Error("Reject the account change");
  await expect(
    runtime.db.transaction(async (tx) => {
      await revokeAccountAccess(tx, target.user.id);
      throw rejected;
    }),
  ).rejects.toBe(rejected);
  expect(
    await runtime.db.query.sessions.findMany({
      columns: { id: true },
      where: { userId: target.user.id },
    }),
  ).toHaveLength(1);
  expect(
    await runtime.db.query.verifications.findMany({ columns: { id: true }, where: { identifier } }),
  ).toHaveLength(1);
});
