import { inArray } from "drizzle-orm";
import { beforeAll, expect, inject, it, vi } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { roles, rolePermissions, userRoles } from "#/infra/db/schema/role.table.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";
import { PERMISSION } from "@tenon/contracts/permissions";

let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Version administrator",
      email: `${crypto.randomUUID()}@example.test`,
      password,
      data: { isSuperAdmin: true },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "203.0.113.90" },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the version administrator fixture to sign in");
  }
  cookie = getSessionCookie(response);
  return async () => {
    await runtime.pool.end();
    await database.drop();
  };
});

function rpc() {
  const requestId = crypto.randomUUID();
  return {
    requestId,
    client: createRpcClient(runtime.request, { cookie, "x-request-id": requestId }),
  };
}
async function seedRole(permissions: readonly string[] = []) {
  const key = crypto.randomUUID();
  const [role] = await runtime.db
    .insert(roles)
    .values({ key, name: { en: key } })
    .returning();
  if (!role) {
    throw new Error("Missing role fixture");
  }
  if (permissions.length > 0) {
    await runtime.db
      .insert(rolePermissions)
      .values(permissions.map((permission) => ({ roleId: role.id, permission })));
  }
  return role;
}
async function seedUser() {
  const [user] = await runtime.db
    .insert(users)
    .values({ name: "Member", email: `${crypto.randomUUID()}@example.test` })
    .returning();
  if (!user) {
    throw new Error("Missing user fixture");
  }
  return user;
}
async function readVersions(table: typeof users | typeof roles, ids: readonly string[]) {
  const rows = await runtime.db
    .select({ id: table.id, version: table.version })
    .from(table)
    .where(inArray(table.id, [...ids]));
  return ids.map((id) => rows.find((row) => row.id === id)?.version);
}

it("rejects a permission save based on an older version and keeps the other administrator's grant", async () => {
  const role = await seedRole([PERMISSION.USER.READ]);
  // Both administrators open the role at version 0; B saves first.
  await rpc().client.role.update({
    roleId: role.id,
    name: {},
    permissions: [PERMISSION.USER.READ, PERMISSION.USER.DELETE],
    version: 0,
  });
  const stale = rpc();
  await expect(
    stale.client.role.update({
      roleId: role.id,
      name: { en: "Stale-" + role.key },
      permissions: [PERMISSION.USER.READ, PERMISSION.ROLE.READ],
      version: 0,
    }),
  ).rejects.toMatchObject({
    code: "EDIT_CONFLICT",
    data: { tenon: { code: "EDIT_CONFLICT", codeNumber: 10009 } },
  });
  expect(
    await runtime.db.query.auditLogs.findMany({ where: { requestId: stale.requestId } }),
  ).toMatchObject([
    {
      action: "role.update",
      targetId: role.id,
      outcome: "failure",
      errorCode: "EDIT_CONFLICT",
      details: {},
    },
  ]);
  const reopened = (await rpc().client.role.list({ q: role.key })).items[0];
  expect(reopened).toMatchObject({
    name: { en: role.key },
    permissions: [PERMISSION.USER.READ, PERMISSION.USER.DELETE],
    version: 1,
  });
  await rpc().client.role.update({
    roleId: role.id,
    name: {},
    permissions: [PERMISSION.USER.READ, PERMISSION.USER.DELETE, PERMISSION.ROLE.READ],
    version: reopened?.version ?? -1,
  });
  expect((await rpc().client.role.list({ q: role.key })).items[0]).toMatchObject({
    permissions: [PERMISSION.USER.READ, PERMISSION.USER.DELETE, PERMISSION.ROLE.READ],
    version: 2,
  });
});

it("answers a stale save of a deleted role with its state conflict", async () => {
  const role = await seedRole();
  await rpc().client.role.delete({ roleId: role.id });
  await expect(
    rpc().client.role.update({ roleId: role.id, name: {}, permissions: [], version: 0 }),
  ).rejects.toMatchObject({ code: "ROLE_STATE_CONFLICT" });
});

it("moves only the versions of members actually added or removed, never the role's", async () => {
  const role = await seedRole();
  const existing = await seedUser();
  const added = await seedUser();
  await runtime.db.insert(userRoles).values({ userId: existing.id, roleId: role.id });
  await rpc().client.role.addMembers({ roleId: role.id, userIds: [existing.id, added.id] });
  expect(await readVersions(users, [existing.id, added.id])).toStrictEqual([0, 1]);
  await rpc().client.role.removeMember({ roleId: role.id, userId: added.id });
  expect(await readVersions(users, [added.id])).toStrictEqual([2]);
  await rpc().client.role.removeMember({ roleId: role.id, userId: added.id });
  expect(await readVersions(users, [added.id])).toStrictEqual([2]);
  expect(await readVersions(roles, [role.id])).toStrictEqual([0]);
});

it("moves the role's version on deletion and restoration, and its former members' on deletion", async () => {
  const role = await seedRole();
  const other = await seedRole();
  const [first, second, bystander] = [await seedUser(), await seedUser(), await seedUser()];
  await runtime.db.insert(userRoles).values([
    { userId: first.id, roleId: role.id },
    { userId: second.id, roleId: role.id },
    { userId: bystander.id, roleId: other.id },
  ]);
  await rpc().client.role.delete({ roleId: role.id });
  expect(await readVersions(roles, [role.id, other.id])).toStrictEqual([1, 0]);
  expect(await readVersions(users, [first.id, second.id, bystander.id])).toStrictEqual([1, 1, 0]);
  await rpc().client.role.restore({ roleId: role.id });
  expect(await readVersions(roles, [role.id])).toStrictEqual([2]);
  expect(await readVersions(users, [first.id, second.id])).toStrictEqual([1, 1]);
});

it("completes two concurrent member additions that share a user", async () => {
  const [first, second] = [await seedRole(), await seedRole()];
  const member = await seedUser();
  const held = await runtime.pool.connect();
  await held.query("begin");
  const pid = (await held.query("select pg_backend_pid() as pid")).rows[0].pid;
  // Both additions lock the shared user before waiting for their role.
  await held.query("select id from roles where id = any($1::uuid[]) for update", [
    [first.id, second.id],
  ]);
  try {
    const additions = [first, second].map((role) =>
      rpc()
        .client.role.addMembers({ roleId: role.id, userIds: [member.id] })
        .then(
          () => "success",
          (error: unknown) => (error instanceof Error && "code" in error ? error.code : error),
        ),
    );
    await vi.waitFor(
      async () => {
        const waiting = await runtime.pool.query(
          "with recursive blocked(pid) as (select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid)) union select a.pid from pg_stat_activity a join blocked b on b.pid=any(pg_blocking_pids(a.pid))) select pid from blocked",
          [pid],
        );
        expect(waiting.rowCount).toBe(2);
      },
      { timeout: 5000 },
    );
    await held.query("commit");
    expect(await Promise.all(additions)).toStrictEqual(["success", "success"]);
    expect(await readVersions(users, [member.id])).toStrictEqual([2]);
  } finally {
    await held.query("rollback");
    held.release();
  }
});
