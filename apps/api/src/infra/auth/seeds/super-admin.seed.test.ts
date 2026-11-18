import { beforeAll, beforeEach, expect, inject, it } from "vite-plus/test";

import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { createTestDatabase } from "#test/database.ts";
import { createAuthRequest, createTestRuntime } from "#test/runtime.ts";

import { seedSuperAdmin } from "./super-admin.seed.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(async () => {
  // The seed refuses while any super administrator exists, so this file owns its database.
  database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  return async () => {
    try {
      await runtime.pool.end();
    } finally {
      await database.drop();
    }
  };
});

beforeEach(async () => {
  // This file's temporary database includes the prior case's real sign-in history.
  await runtime.db.delete(auditLogs);
  await runtime.db.delete(users);
});

function createInput(password: string = crypto.randomUUID()) {
  return { email: `${crypto.randomUUID()}@example.test`, password, name: "Seeded administrator" };
}

function readUsers() {
  return runtime.db.query.users.findMany({
    columns: {
      id: true,
      email: true,
      name: true,
      isSuperAdmin: true,
      isPasswordSetupRequired: true,
      disabledAt: true,
      deletedAt: true,
    },
  });
}

it("creates one super administrator whose seeded password opens first-password setup", async () => {
  const input = createInput();
  const result = await seedSuperAdmin(runtime.db, runtime.auth, input);
  if (result.status !== "created") {
    throw new Error(`Expected a created super administrator, got ${result.reason}`);
  }
  await expect(readUsers()).resolves.toStrictEqual([
    {
      id: result.userId,
      email: input.email,
      name: input.name,
      isSuperAdmin: true,
      isPasswordSetupRequired: true,
      disabledAt: null,
      deletedAt: null,
    },
  ]);

  const signIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: input.email, password: input.password },
      { "x-real-ip": "198.51.100.10" },
    ),
  );
  expect(signIn.status).toBe(200);
  await expect(signIn.json()).resolves.toMatchObject({
    user: { id: result.userId, isPasswordSetupRequired: true },
  });
});

it("refuses a second super administrator without changes", async () => {
  await expect(seedSuperAdmin(runtime.db, runtime.auth, createInput())).resolves.toMatchObject({
    status: "created",
  });
  const before = await readUsers();
  await expect(seedSuperAdmin(runtime.db, runtime.auth, createInput())).resolves.toStrictEqual({
    status: "refused",
    reason: "SUPER_ADMIN_EXISTS",
  });
  await expect(readUsers()).resolves.toStrictEqual(before);
});

it("refuses an email that belongs to an existing account without changes", async () => {
  const input = createInput();
  await runtime.auth.api.createUser({
    body: { email: input.email, password: crypto.randomUUID(), name: "Existing account" },
  });
  const before = await readUsers();
  for (const email of [input.email, input.email.toUpperCase()]) {
    await expect(
      seedSuperAdmin(runtime.db, runtime.auth, { ...input, email }),
    ).resolves.toStrictEqual({ status: "refused", reason: "EMAIL_TAKEN" });
  }
  await expect(readUsers()).resolves.toStrictEqual(before);
});

it("leaves no account behind when the credential insert fails, so a retry succeeds", async () => {
  const input = createInput();
  await runtime.pool.query(
    "alter table accounts add constraint seed_test_reject_check check (false) not valid",
  );
  try {
    await expect(seedSuperAdmin(runtime.db, runtime.auth, input)).rejects.toMatchObject({
      cause: { constraint: "seed_test_reject_check" },
    });
  } finally {
    await runtime.pool.query("alter table accounts drop constraint seed_test_reject_check");
  }
  await expect(readUsers()).resolves.toStrictEqual([]);
  await expect(seedSuperAdmin(runtime.db, runtime.auth, input)).resolves.toMatchObject({
    status: "created",
  });
});

it("refuses passwords outside 8 to 128 characters and accepts both limits", async () => {
  for (const password of ["a".repeat(7), "a".repeat(129)]) {
    await expect(
      seedSuperAdmin(runtime.db, runtime.auth, createInput(password)),
    ).resolves.toStrictEqual({ status: "refused", reason: "PASSWORD_POLICY" });
  }
  await expect(readUsers()).resolves.toStrictEqual([]);

  for (const password of ["a".repeat(8), "a".repeat(128)]) {
    await expect(
      seedSuperAdmin(runtime.db, runtime.auth, createInput(password)),
    ).resolves.toMatchObject({ status: "created" });
    await runtime.db.delete(users);
  }
});
