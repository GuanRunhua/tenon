import { eq } from "drizzle-orm";
import { Client } from "pg";
import { beforeAll, expect, it, vi } from "vite-plus/test";

import { createDb } from "#/infra/db/db.factory.ts";
import { accounts, users, verifications } from "#/infra/db/schema/auth.table.ts";
import { createAuthRequest, createTestRuntime } from "#test/runtime.ts";

import { revokeAccountAccess } from "./account-access.util.ts";
import * as passwordUtils from "./password.util.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime({ passwordHasher: "scrypt" });
  return async () => {
    await runtime.pool.end();
  };
});

// Setup writes retain an actual signed-in session, including when two requests share it.
async function createPendingSession() {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@example.test`,
      password,
      name: "Concurrent setup",
      data: { isPasswordSetupRequired: true },
    },
  });
  const signedIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "192.0.2.231" },
    ),
  );
  expect(signedIn.status).toBe(200);
  const session = await runtime.db.query.sessions.findFirst({
    columns: { id: true },
    where: { userId: user.id },
  });
  if (!session) {
    throw new Error("Expected the pending account's real session");
  }
  return { user, session };
}

it("lets only one of two concurrent first-password completions succeed", async () => {
  const { user, session } = await createPendingSession();
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  const [firstHash, secondHash] = await Promise.all([
    passwordUtils.hashPassword(runtime.auth, first),
    passwordUtils.hashPassword(runtime.auth, second),
  ]);
  const complete = (hash: string) =>
    runtime.db.transaction((tx) =>
      passwordUtils.completeInitialPassword(tx, user.id, session.id, hash),
    );

  const [isFirstCompleted, isSecondCompleted] = await Promise.all([
    complete(firstHash),
    complete(secondHash),
  ]);

  expect(isFirstCompleted).not.toBe(isSecondCompleted);
  const stored = (await passwordUtils.findCredentialPasswordHash(runtime.db, user.id)) ?? "";
  await expect(passwordUtils.verifyPassword(runtime.auth, stored, first)).resolves.toBe(
    isFirstCompleted,
  );
  await expect(passwordUtils.verifyPassword(runtime.auth, stored, second)).resolves.toBe(
    isSecondCompleted,
  );
  await expect(complete(firstHash)).resolves.toBe(false);
});

it("revokes an outstanding welcome or reset link when first-password setup completes", async () => {
  const { user, session } = await createPendingSession();
  const token = crypto.randomUUID();
  await runtime.db.insert(verifications).values({
    identifier: `reset-password:${token}`,
    value: user.id,
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  const hash = await passwordUtils.hashPassword(runtime.auth, crypto.randomUUID());

  await expect(
    runtime.db.transaction((tx) =>
      passwordUtils.completeInitialPassword(tx, user.id, session.id, hash),
    ),
  ).resolves.toBe(true);

  const reset = await runtime.request(
    createAuthRequest("/api/auth/reset-password", { token, newPassword: crypto.randomUUID() }),
  );
  expect(reset.status).toBe(400);
  await expect(reset.json()).resolves.toMatchObject({ code: "INVALID_TOKEN" });
  const stored = (await passwordUtils.findCredentialPasswordHash(runtime.db, user.id)) ?? "";
  expect(stored).toBe(hash);
});

it("reads session revocation after waiting for an administrative reset's user lock", async () => {
  const { user, session } = await createPendingSession();
  const oldRequestPassword = crypto.randomUUID();
  const replacement = crypto.randomUUID();
  const [oldHash, replacementHash] = await Promise.all([
    passwordUtils.hashPassword(runtime.auth, oldRequestPassword),
    passwordUtils.hashPassword(runtime.auth, replacement),
  ]);
  const connection = new Client({ connectionString: runtime.config.DATABASE_URL });
  await connection.connect();
  const setupDb = createDb(connection);
  const locked = Promise.withResolvers<void>();
  const commit = Promise.withResolvers<void>();
  const reset = runtime.db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for("update");
    await passwordUtils.setInitialPassword(tx, user.id, replacementHash);
    await revokeAccountAccess(tx, user.id);
    locked.resolve();
    await commit.promise;
  });
  try {
    await locked.promise;
    const pid = await connection.query<{ pid: number }>("select pg_backend_pid() as pid");
    const setup = Promise.allSettled([
      setupDb.transaction((tx) =>
        passwordUtils.completeInitialPassword(tx, user.id, session.id, oldHash),
      ),
    ]);
    try {
      // Observe the exact backend waiting; a delay alone cannot prove the pre-commit snapshot case.
      await vi.waitFor(async () => {
        const waiting = await runtime.pool.query<{ wait_event_type: string | null }>(
          "select wait_event_type from pg_stat_activity where pid = $1",
          [pid.rows[0]?.pid],
        );
        expect(waiting.rows).toStrictEqual([{ wait_event_type: "Lock" }]);
      });
    } finally {
      commit.resolve();
    }
    await reset;
    expect(await setup).toMatchObject([{ status: "rejected", reason: { code: "UNAUTHORIZED" } }]);
    const stored = (await passwordUtils.findCredentialPasswordHash(runtime.db, user.id)) ?? "";
    expect(await passwordUtils.verifyPassword(runtime.auth, stored, replacement)).toBe(true);
    expect(await passwordUtils.verifyPassword(runtime.auth, stored, oldRequestPassword)).toBe(
      false,
    );
    expect(
      await runtime.db.query.users.findFirst({
        columns: { isPasswordSetupRequired: true },
        where: { id: user.id },
      }),
    ).toStrictEqual({ isPasswordSetupRequired: true });
  } finally {
    commit.resolve();
    await reset;
    await connection.end();
  }
});

it("inserts a pending credential user that can sign in with the configured password hash", async () => {
  expect(passwordUtils.insertCredentialUser).toBeTypeOf("function");
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const passwordHash = await passwordUtils.hashPassword(runtime.auth, password);
  const created = await runtime.db.transaction((tx) =>
    passwordUtils.insertCredentialUser(tx, { name: "Created member", email, passwordHash }),
  );
  const stored = await runtime.db.query.users.findFirst({
    columns: {
      id: true,
      name: true,
      email: true,
      isSuperAdmin: true,
      isPasswordSetupRequired: true,
      disabledAt: true,
      deletedAt: true,
    },
    where: { id: created.id },
  });
  expect(stored).toStrictEqual({
    id: created.id,
    name: "Created member",
    email,
    isSuperAdmin: false,
    isPasswordSetupRequired: true,
    disabledAt: null,
    deletedAt: null,
  });
  expect(created.id[14]).toBe("7");
  const credential = await runtime.db.query.accounts.findFirst({ where: { userId: created.id } });
  expect(credential).toMatchObject({
    userId: created.id,
    accountId: created.id,
    providerId: "credential",
  });
  expect(
    await passwordUtils.verifyPassword(runtime.auth, credential?.password ?? "", password),
  ).toBe(true);
  const signedIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "192.0.2.233" },
    ),
  );
  expect(signedIn.status).toBe(200);
  await expect(signedIn.json()).resolves.toMatchObject({
    user: { id: created.id, isPasswordSetupRequired: true },
  });
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: created.id } }),
  ).toStrictEqual([]);
});

it("keeps credential insertion inside the caller's transaction", async () => {
  expect(passwordUtils.insertCredentialUser).toBeTypeOf("function");
  const email = `${crypto.randomUUID()}@example.test`;
  const passwordHash = await passwordUtils.hashPassword(runtime.auth, crypto.randomUUID());
  const rejected = new Error("Reject the surrounding operation");
  let userId: string | undefined;
  await expect(
    runtime.db.transaction(async (tx) => {
      const created = await passwordUtils.insertCredentialUser(tx, {
        name: "Rolled back member",
        email,
        passwordHash,
      });
      userId = created.id;
      throw rejected;
    }),
  ).rejects.toBe(rejected);
  if (!userId) {
    throw new Error("Expected the transaction to insert its own user before rollback");
  }
  expect(await runtime.db.query.users.findFirst({ where: { email } })).toBeUndefined();
  expect(await runtime.db.query.accounts.findMany({ where: { userId } })).toStrictEqual([]);
});

it("sets a fresh initial credential without clearing disablement or changing another account", async () => {
  expect(passwordUtils.setInitialPassword).toBeTypeOf("function");
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Reset member",
      email: `${crypto.randomUUID()}@example.test`,
      password: crypto.randomUUID(),
    },
  });
  const disabledAt = new Date("2026-10-01T00:00:00Z");
  const oldTimestamp = new Date("2026-09-01T00:00:00Z");
  await runtime.db
    .update(users)
    .set({ disabledAt, updatedAt: oldTimestamp })
    .where(eq(users.id, user.id));
  await runtime.db
    .update(accounts)
    .set({ updatedAt: oldTimestamp })
    .where(eq(accounts.userId, user.id));
  const { user: other } = await runtime.auth.api.createUser({
    body: {
      name: "Other member",
      email: `${crypto.randomUUID()}@example.test`,
      password: crypto.randomUUID(),
    },
  });
  const otherBefore = await runtime.db.query.accounts.findFirst({ where: { userId: other.id } });
  const password = crypto.randomUUID();
  const passwordHash = await passwordUtils.hashPassword(runtime.auth, password);
  await runtime.db.transaction((tx) => passwordUtils.setInitialPassword(tx, user.id, passwordHash));
  const stored = await runtime.db.query.users.findFirst({
    columns: { isPasswordSetupRequired: true, disabledAt: true, updatedAt: true },
    where: { id: user.id },
  });
  expect(stored).toMatchObject({ isPasswordSetupRequired: true, disabledAt });
  expect(stored?.updatedAt.getTime()).toBeGreaterThan(oldTimestamp.getTime());
  const credential = await runtime.db.query.accounts.findFirst({
    where: { userId: user.id, providerId: "credential" },
  });
  expect(
    await passwordUtils.verifyPassword(runtime.auth, credential?.password ?? "", password),
  ).toBe(true);
  expect(credential?.updatedAt.getTime()).toBeGreaterThan(oldTimestamp.getTime());
  expect(await runtime.db.query.accounts.findFirst({ where: { userId: other.id } })).toStrictEqual(
    otherBefore,
  );
  const denied = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "192.0.2.234" },
    ),
  );
  expect(denied.status).toBe(403);
  await expect(denied.json()).resolves.toMatchObject({ code: "ACCOUNT_DISABLED" });
});

it("rolls back both the credential and pending flag when the surrounding reset fails", async () => {
  expect(passwordUtils.setInitialPassword).toBeTypeOf("function");
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Unchanged member", email: `${crypto.randomUUID()}@example.test`, password },
  });
  const newPassword = crypto.randomUUID();
  const passwordHash = await passwordUtils.hashPassword(runtime.auth, newPassword);
  const rejected = new Error("Reject the surrounding password reset");
  await expect(
    runtime.db.transaction(async (tx) => {
      await passwordUtils.setInitialPassword(tx, user.id, passwordHash);
      throw rejected;
    }),
  ).rejects.toBe(rejected);
  const storedHash = await passwordUtils.findCredentialPasswordHash(runtime.db, user.id);
  expect(await passwordUtils.verifyPassword(runtime.auth, storedHash ?? "", password)).toBe(true);
  expect(await passwordUtils.verifyPassword(runtime.auth, storedHash ?? "", newPassword)).toBe(
    false,
  );
  expect(
    await runtime.db.query.users.findFirst({
      columns: { isPasswordSetupRequired: true },
      where: { id: user.id },
    }),
  ).toStrictEqual({ isPasswordSetupRequired: false });
});

it("establishes a credential when an existing user has no password account", async () => {
  expect(passwordUtils.setInitialPassword).toBeTypeOf("function");
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Passwordless member", email: `${crypto.randomUUID()}@example.test` },
  });
  expect(await runtime.db.query.accounts.findMany({ where: { userId: user.id } })).toHaveLength(0);
  const password = crypto.randomUUID();
  const passwordHash = await passwordUtils.hashPassword(runtime.auth, password);
  await runtime.db.transaction((tx) => passwordUtils.setInitialPassword(tx, user.id, passwordHash));
  const signedIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "192.0.2.235" },
    ),
  );
  expect(signedIn.status).toBe(200);
  await expect(signedIn.json()).resolves.toMatchObject({
    user: { id: user.id, isPasswordSetupRequired: true },
  });
});
