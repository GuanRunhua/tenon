import { eq } from "drizzle-orm";
import { beforeAll, expect, inject, it, vi } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { roles, rolePermissions, userRoles } from "#/infra/db/schema/role.table.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { PERMISSION, PERMISSIONS } from "@tenon/contracts/permissions";
let runtime: ReturnType<typeof createTestRuntime>;
let actors: Record<
  "admin" | "ordinary" | "reader" | "pending" | "disabled" | "deleted",
  { id: string; cookie: string }
>;
let actorIp = 1;
beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  actors = {
    admin: await signIn(true),
    ordinary: await signIn(false),
    reader: await signIn(false),
    pending: await signIn(true, true),
    disabled: await signIn(true),
    deleted: await signIn(true),
  };
  await runtime.db
    .update(users)
    .set({ disabledAt: new Date() })
    .where(eq(users.id, actors.disabled.id));
  await runtime.db
    .update(users)
    .set({ deletedAt: new Date(), disabledAt: new Date() })
    .where(eq(users.id, actors.deleted.id));
  const role = await seedRole();
  await runtime.db
    .insert(rolePermissions)
    .values({ roleId: role.id, permission: PERMISSION.ROLE.READ });
  await runtime.db.insert(userRoles).values({ userId: actors.reader.id, roleId: role.id });
  return async () => {
    await runtime.pool.end();
    await database.drop();
  };
});
// Authenticated fixtures retain real cookies while the database controls their next-request state.
async function signIn(isSuperAdmin: boolean, isPasswordSetupRequired = false) {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Role actor",
      email: `${crypto.randomUUID()}@example.test`,
      password,
      data: { isSuperAdmin, isPasswordSetupRequired },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": `203.0.113.${actorIp++}` },
    ),
  );
  expect(response.status).toBe(200);
  return { id: user.id, cookie: getSessionCookie(response) };
}
// Each request carries independent audit identity through the production HTTP boundary.
function rpc(cookie = actors.admin.cookie) {
  const requestId = crypto.randomUUID();
  return {
    requestId,
    client: createRpcClient(runtime.request, {
      cookie,
      "x-request-id": requestId,
      "x-real-ip": "198.51.100.18",
      "user-agent": "Roles regression",
    }),
  };
}
// Raw requests exercise invalid input and independent wire error status/code/number.
async function raw(
  operation: string,
  input: unknown,
  cookie: string | undefined = actors.admin.cookie,
) {
  const requestId = crypto.randomUUID();
  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/api/rpc/role/${operation}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": requestId,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify({ json: input }),
    }),
  );
  return { response, requestId };
}
// Direct fixtures describe persisted state, not a substitute for the service under test.
async function seedRole(fields: Partial<typeof roles.$inferInsert> = {}) {
  const key = crypto.randomUUID();
  const [role] = await runtime.db
    .insert(roles)
    .values({ key, name: { en: key }, ...fields })
    .returning();
  if (!role) {
    throw new Error("Missing role fixture");
  }
  return role;
}
async function seedUser(fields: Partial<typeof users.$inferInsert> = {}) {
  const [user] = await runtime.db
    .insert(users)
    .values({ name: "Member", email: `${crypto.randomUUID()}@example.test`, ...fields })
    .returning();
  if (!user) {
    throw new Error("Missing user fixture");
  }
  return user;
}
function audit(requestId: string) {
  return runtime.db.query.auditLogs.findMany({ where: { requestId } });
}
// Backdates a role so the next write must advance updated_at on its own.
async function backdateRole(roleId: string) {
  await runtime.db
    .update(roles)
    .set({ updatedAt: new Date(0) })
    .where(eq(roles.id, roleId));
}
async function readRoleUpdatedAt(roleId: string) {
  const role = await runtime.db.query.roles.findFirst({
    columns: { updatedAt: true },
    where: { id: roleId },
  });
  return role?.updatedAt.getTime();
}
const OPERATIONS = [
  "list",
  "create",
  "update",
  "delete",
  "restore",
  "addMembers",
  "removeMember",
] as const;
// Invalid and denied calls still supply each operation's real input shape.
function inputFor(
  operation: (typeof OPERATIONS)[number],
  roleId: string = crypto.randomUUID(),
  userId: string = crypto.randomUUID(),
) {
  if (operation === "list") {
    return {};
  }
  if (operation === "create") {
    const key = crypto.randomUUID();
    return { key, name: { en: key }, permissions: [] };
  }
  if (operation === "update") {
    return { roleId, name: {}, permissions: [] };
  }
  if (operation === "addMembers") {
    return { roleId, userIds: [userId] };
  }
  if (operation === "removeMember") {
    return { roleId, userId };
  }
  return { roleId };
}
it("checks all seven role procedures across rejected actors before audit", async () => {
  const cases = [
    [undefined, "UNAUTHORIZED", 10001, 401],
    [actors.ordinary.cookie, "FORBIDDEN", 10002, 403],
    [actors.pending.cookie, "PASSWORD_SETUP_REQUIRED", 11002, 403],
    [actors.disabled.cookie, "ACCOUNT_DISABLED", 11001, 403],
    [actors.deleted.cookie, "UNAUTHORIZED", 10001, 401],
  ] as const;
  expect(OPERATIONS).toHaveLength(7);
  expect(cases).toHaveLength(5);
  for (const [cookie, code, codeNumber, status] of cases) {
    for (const operation of OPERATIONS) {
      const { response, requestId } = await raw(operation, inputFor(operation), cookie ?? "");
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({
        json: { code, data: { tenon: { code, codeNumber } } },
      });
      expect(await audit(requestId)).toStrictEqual([]);
    }
  }
  const reader = rpc(actors.reader.cookie);
  expect((await reader.client.role.list({})).items.length).toBeGreaterThan(0);
  for (const operation of OPERATIONS.filter((key) => key !== "list")) {
    const { response, requestId } = await raw(operation, inputFor(operation), actors.reader.cookie);
    expect(response.status).toBe(403);
    expect(await audit(requestId)).toStrictEqual([]);
  }
});
it("rejects invalid input and missing read dependencies before audit", async () => {
  for (const operation of OPERATIONS) {
    const invalid = operation === "list" ? { page: 1.5 } : { ...inputFor(operation), extra: true };
    const { response, requestId } = await raw(operation, invalid);
    expect(response.status).toBe(400);
    expect(await audit(requestId)).toStrictEqual([]);
  }
  const { response, requestId } = await raw("create", {
    key: "invalid-grants",
    name: { en: "Invalid grants" },
    permissions: ["user.create"],
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    json: {
      code: "BAD_REQUEST",
      data: {
        tenon: {
          data: {
            issues: [
              {
                path: ["permissions"],
                code: "PERMISSION_READ_REQUIRED",
                params: { permission: "user.read" },
              },
            ],
          },
        },
      },
    },
  });
  expect(await audit(requestId)).toStrictEqual([]);
});
it("creates, updates, manages members, deletes and restores with precise audited changes", async () => {
  const key = crypto.randomUUID();
  const created = rpc();
  const result = await created.client.role.create({
    key,
    name: { en: ` ${key} ` },
    permissions: ["user.read", "user.create"],
  });
  expect(result).toStrictEqual({ roleId: expect.any(String) });
  const { roleId } = result;
  expect(await audit(created.requestId)).toMatchObject([
    {
      actorId: actors.admin.id,
      action: "role.create",
      targetType: "role",
      targetId: roleId,
      outcome: "success",
      errorCode: null,
      ipAddress: "198.51.100.18",
      userAgent: "Roles regression",
      details: {
        changes: {
          key: { from: null, to: key },
          "name.en": { from: null, to: key },
          permissions: { from: null, to: ["user.create", "user.read"] },
        },
      },
    },
  ]);
  await backdateRole(roleId);
  const updated = rpc();
  await expect(
    updated.client.role.update({
      roleId,
      name: { en: `${key}-edited`, "zh-CN": "中文" + key },
      permissions: ["role.read"],
    }),
  ).resolves.toStrictEqual({ roleId });
  expect(await readRoleUpdatedAt(roleId)).toBeGreaterThan(0);
  expect((await audit(updated.requestId))[0]?.details).toStrictEqual({
    changes: {
      "name.en": { from: key, to: `${key}-edited` },
      "name.zh-CN": { from: null, to: "中文" + key },
      permissions: { from: ["user.create", "user.read"], to: ["role.read"] },
    },
  });
  const repeated = rpc();
  await repeated.client.role.update({
    roleId,
    name: { en: `${key}-edited`, "zh-CN": "中文" + key },
    permissions: ["role.read"],
  });
  expect((await audit(repeated.requestId))[0]?.details).toStrictEqual({ changes: {} });
  const member = await seedUser({ disabledAt: new Date() });
  const add = rpc();
  await expect(add.client.role.addMembers({ roleId, userIds: [member.id] })).resolves.toStrictEqual(
    { roleId },
  );
  expect((await audit(add.requestId))[0]?.details).toStrictEqual({
    changes: {},
    addedUserIds: [member.id],
  });
  const noAdd = rpc();
  await noAdd.client.role.addMembers({ roleId, userIds: [member.id] });
  expect((await audit(noAdd.requestId))[0]?.details).toStrictEqual({
    changes: {},
    addedUserIds: [],
  });
  const list = await rpc().client.role.list({ q: key });
  expect(list.items).toHaveLength(1);
  expect(list.items[0]).toStrictEqual({
    id: roleId,
    key,
    name: { en: `${key}-edited`, "zh-CN": "中文" + key },
    status: "active",
    permissions: ["role.read"],
    memberCount: 1,
    createdAt: expect.any(String),
  });
  const remove = rpc();
  await remove.client.role.removeMember({ roleId, userId: member.id });
  expect((await audit(remove.requestId))[0]?.details).toStrictEqual({
    changes: {},
    removedUserIds: [member.id],
  });
  const absent = rpc();
  await absent.client.role.removeMember({ roleId, userId: member.id });
  expect((await audit(absent.requestId))[0]?.details).toStrictEqual({
    changes: {},
    removedUserIds: [],
  });
  await rpc().client.role.addMembers({ roleId, userIds: [member.id] });
  await backdateRole(roleId);
  const deleted = rpc();
  await deleted.client.role.delete({ roleId });
  expect(await readRoleUpdatedAt(roleId)).toBeGreaterThan(0);
  expect((await audit(deleted.requestId))[0]?.details).toStrictEqual({
    changes: { deleted: { from: false, to: true } },
    removedUserIds: [member.id],
  });
  expect(await runtime.db.query.userRoles.findMany({ where: { roleId } })).toStrictEqual([]);
  expect((await rpc().client.role.list({ q: key })).items).toStrictEqual([]);
  expect(
    (
      await rpc().client.role.list({
        q: key,
        filter: {
          combinator: "and",
          rules: [{ field: "status", operator: "=", value: "deleted" }],
        },
      })
    ).items[0],
  ).toMatchObject({
    id: roleId,
    status: "deleted",
    memberCount: 0,
    permissions: ["role.read"],
  });
  await backdateRole(roleId);
  const restored = rpc();
  await restored.client.role.restore({ roleId });
  expect(await readRoleUpdatedAt(roleId)).toBeGreaterThan(0);
  expect((await audit(restored.requestId))[0]?.details).toStrictEqual({
    changes: { deleted: { from: true, to: false } },
  });
  expect((await rpc().client.role.list({ q: key })).items[0]).toMatchObject({
    id: roleId,
    status: "active",
    memberCount: 0,
    permissions: ["role.read"],
  });
});
it("records unknown and wrong-state target failures without mutation", async () => {
  const user = await seedUser();
  const deleted = await seedRole({ deletedAt: new Date() });
  const active = await seedRole();
  for (const operation of ["update", "delete", "restore", "addMembers", "removeMember"] as const) {
    const unknown = await raw(operation, inputFor(operation, crypto.randomUUID(), user.id));
    expect(unknown.response.status).toBe(404);
    expect((await audit(unknown.requestId))[0]).toMatchObject({
      outcome: "failure",
      errorCode: "NOT_FOUND",
      details: {},
    });
    const roleId = operation === "restore" ? active.id : deleted.id;
    const invalid = await raw(operation, inputFor(operation, roleId, user.id));
    expect(invalid.response.status).toBe(409);
    expect(await invalid.response.json()).toMatchObject({
      json: { code: "ROLE_STATE_CONFLICT", data: { tenon: { codeNumber: 22005 } } },
    });
    expect((await audit(invalid.requestId))[0]).toMatchObject({
      outcome: "failure",
      errorCode: "ROLE_STATE_CONFLICT",
    });
  }
  for (const operation of ["addMembers", "removeMember"] as const) {
    const unknownMember = await raw(operation, inputFor(operation, active.id, crypto.randomUUID()));
    expect(unknownMember.response.status).toBe(404);
    expect(await unknownMember.response.json()).toMatchObject({
      json: { code: "NOT_FOUND", data: { tenon: { codeNumber: 10003 } } },
    });
    expect((await audit(unknownMember.requestId))[0]).toMatchObject({
      outcome: "failure",
      errorCode: "NOT_FOUND",
      details: {},
    });
    for (const fields of [{ isSuperAdmin: true }, { deletedAt: new Date() }]) {
      const target = await seedUser(fields);
      const { response } = await raw(operation, inputFor(operation, active.id, target.id));
      expect(response.status).toBe("isSuperAdmin" in fields ? 403 : 409);
      expect(await response.json()).toMatchObject({
        json: { code: "isSuperAdmin" in fields ? "USER_PROTECTED" : "USER_STATE_CONFLICT" },
      });
    }
  }
});
it("preserves missing-member and SQL target order before role failures", async () => {
  // Fixed UUIDs make SQL target order independent of the request and fixture insertion order.
  const deleted = await seedUser({
    id: "00000000-0000-4000-8000-000000000001",
    deletedAt: new Date(),
    disabledAt: new Date(),
    isPasswordSetupRequired: true,
  });
  const protectedDeleted = await seedUser({
    id: "f0000000-0000-4000-8000-000000000001",
    isSuperAdmin: true,
    deletedAt: new Date(),
  });
  const pending = await seedUser({ isPasswordSetupRequired: true });
  const activeRole = await seedRole();
  const deletedRole = await seedRole({ deletedAt: new Date() });
  const missingRoleId = crypto.randomUUID();
  const missingUserId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  const existingRoles = [activeRole, deletedRole];
  await runtime.db
    .insert(userRoles)
    .values(existingRoles.map((role) => ({ userId: actors.ordinary.id, roleId: role.id })));
  const before = await Promise.all(
    existingRoles.map((role) =>
      runtime.db.query.userRoles.findMany({ where: { roleId: role.id } }),
    ),
  );
  const batchCases = [
    {
      userIds: [pending.id, protectedDeleted.id, deleted.id, missingUserId],
      code: "NOT_FOUND",
      codeNumber: 10003,
      status: 404,
    },
    {
      userIds: [pending.id, protectedDeleted.id, deleted.id],
      code: "USER_STATE_CONFLICT",
      codeNumber: 21002,
      status: 409,
    },
    {
      userIds: [deleted.id, protectedDeleted.id, pending.id],
      code: "USER_STATE_CONFLICT",
      codeNumber: 21002,
      status: 409,
    },
  ];
  expect(batchCases).toHaveLength(3);
  const cases = batchCases.flatMap((item) =>
    [activeRole.id, missingRoleId, deletedRole.id].map((roleId) => ({
      ...item,
      operation: "addMembers",
      input: { roleId, userIds: item.userIds },
    })),
  );
  for (const operation of ["addMembers", "removeMember"] as const) {
    for (const roleId of [missingRoleId, deletedRole.id]) {
      for (const target of [
        { userId: deleted.id, code: "USER_STATE_CONFLICT", codeNumber: 21002, status: 409 },
        { userId: protectedDeleted.id, code: "USER_PROTECTED", codeNumber: 21001, status: 403 },
      ]) {
        const { response, requestId } = await raw(
          operation,
          inputFor(operation, roleId, target.userId),
        );
        expect(response.status).toBe(target.status);
        expect(await response.json()).toMatchObject({
          json: { code: target.code, data: { tenon: { codeNumber: target.codeNumber } } },
        });
        const records = await audit(requestId);
        expect(records.map((record) => record.details)).toStrictEqual([{}]);
        expect(records).toMatchObject([
          {
            actorId: actors.admin.id,
            action: `role.${operation}`,
            targetType: "role",
            targetId: roleId,
            outcome: "failure",
            errorCode: target.code,
            details: {},
          },
        ]);
      }
    }
  }
  expect(cases).toHaveLength(9);
  for (const item of cases) {
    const { response, requestId } = await raw(item.operation, item.input);
    expect(response.status).toBe(item.status);
    expect(await response.json()).toMatchObject({
      json: { code: item.code, data: { tenon: { codeNumber: item.codeNumber } } },
    });
    const records = await audit(requestId);
    expect(records.map((record) => record.details)).toStrictEqual([{}]);
    expect(records).toMatchObject([
      {
        actorId: actors.admin.id,
        action: "role.addMembers",
        targetType: "role",
        targetId: item.input.roleId,
        outcome: "failure",
        errorCode: item.code,
        details: {},
      },
    ]);
    expect(
      await Promise.all(
        existingRoles.map((role) =>
          runtime.db.query.userRoles.findMany({ where: { roleId: role.id } }),
        ),
      ),
    ).toStrictEqual(before);
  }
  const add = rpc();
  await expect(
    add.client.role.addMembers({ roleId: activeRole.id, userIds: [pending.id] }),
  ).resolves.toStrictEqual({ roleId: activeRole.id });
  expect(await audit(add.requestId)).toMatchObject([
    { outcome: "success", details: { changes: {}, addedUserIds: [pending.id] } },
  ]);
  const remove = rpc();
  await expect(
    remove.client.role.removeMember({ roleId: activeRole.id, userId: pending.id }),
  ).resolves.toStrictEqual({ roleId: activeRole.id });
  expect(await audit(remove.requestId)).toMatchObject([
    { outcome: "success", details: { changes: {}, removedUserIds: [pending.id] } },
  ]);
});
it("reports key, English and explicit-Chinese uniqueness including deleted reservations", async () => {
  for (const isDeleted of [false, true]) {
    const base = await seedRole({
      name: { en: `English-${crypto.randomUUID()}`, "zh-CN": `中文-${crypto.randomUUID()}` },
      deletedAt: isDeleted ? new Date() : null,
    });
    const cases = [
      {
        input: { key: base.key, name: { en: base.name.en }, permissions: [] },
        code: isDeleted ? "ROLE_KEY_BELONGS_TO_DELETED_ROLE" : "ROLE_KEY_TAKEN",
        codeNumber: isDeleted ? 22002 : 22001,
        data: isDeleted ? { roleId: base.id } : undefined,
      },
      {
        input: {
          key: crypto.randomUUID(),
          name: { en: ` ${base.name.en.toUpperCase()} ` },
          permissions: [],
        },
        code: isDeleted ? "ROLE_NAME_BELONGS_TO_DELETED_ROLE" : "ROLE_NAME_TAKEN",
        codeNumber: isDeleted ? 22004 : 22003,
        data: { ...(isDeleted ? { roleId: base.id } : {}), locale: "en" },
      },
      {
        input: {
          key: crypto.randomUUID(),
          name: { en: crypto.randomUUID(), "zh-CN": base.name["zh-CN"]?.toUpperCase() },
          permissions: [],
        },
        code: isDeleted ? "ROLE_NAME_BELONGS_TO_DELETED_ROLE" : "ROLE_NAME_TAKEN",
        codeNumber: isDeleted ? 22004 : 22003,
        data: { ...(isDeleted ? { roleId: base.id } : {}), locale: "zh-CN" },
      },
    ];
    expect(cases).toHaveLength(3);
    for (const item of cases) {
      const { response, requestId } = await raw("create", item.input);
      expect(response.status).toBe(409);
      const body = await response.json();
      expect(body).toMatchObject({
        json: {
          code: item.code,
          data: {
            tenon: { codeNumber: item.codeNumber, ...(item.data ? { data: item.data } : {}) },
          },
        },
      });
      expect((await audit(requestId))[0]).toMatchObject({
        errorCode: item.code,
        outcome: "failure",
        details: { key: item.input.key },
      });
    }
    const edit = await seedRole();
    const { response } = await raw("update", {
      roleId: edit.id,
      name: { en: base.name.en },
      permissions: [],
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      json: { code: isDeleted ? "ROLE_NAME_BELONGS_TO_DELETED_ROLE" : "ROLE_NAME_TAKEN" },
    });
  }
});
it("returns one conflict for simultaneous creates and precisely maps an uncommitted deleted-name race", async () => {
  const key = crypto.randomUUID();
  const results = await Promise.all([
    rpc()
      .client.role.create({ key, name: { en: crypto.randomUUID() }, permissions: [] })
      .then(
        () => "success",
        (error: unknown) => error,
      ),
    rpc()
      .client.role.create({ key, name: { en: crypto.randomUUID() }, permissions: [] })
      .then(
        () => "success",
        (error: unknown) => error,
      ),
  ]);
  expect(results.filter((value) => value === "success")).toHaveLength(1);
  expect(results.find((value) => value !== "success")).toMatchObject({
    code: "ROLE_KEY_TAKEN",
    data: { tenon: { codeNumber: 22001 } },
  });
  const held = await runtime.pool.connect();
  await held.query("begin");
  const heldPid = (await held.query("select pg_backend_pid() as pid")).rows[0].pid;
  const raceKey = crypto.randomUUID();
  const name = `Race-${crypto.randomUUID()}`;
  const reserved = (
    await held.query(
      "insert into roles(key,name,deleted_at) values($1,jsonb_build_object('en',$2::text),now()) returning id",
      [raceKey, name],
    )
  ).rows[0];
  try {
    const pending = raw("create", {
      key: crypto.randomUUID(),
      name: { en: name.toUpperCase() },
      permissions: [],
    });
    await vi.waitFor(
      async () => {
        const waiting = await runtime.pool.query(
          "select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid))",
          [heldPid],
        );
        expect(waiting.rowCount).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    await held.query("commit");
    const { response } = await pending;
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      json: {
        code: "ROLE_NAME_BELONGS_TO_DELETED_ROLE",
        data: { tenon: { codeNumber: 22004, data: { roleId: reserved.id, locale: "en" } } },
      },
    });
  } finally {
    await held.query("rollback");
    held.release();
  }
});
it("preserves literal search and status scope across count and corrected pages", async () => {
  const tag = crypto.randomUUID();
  const created = await Promise.all([
    seedRole({ name: { en: `${tag}%_\\A` } }),
    seedRole({ name: { en: `${tag}-B`, "zh-CN": `中文${tag}` } }),
    seedRole({ name: { en: `${tag}-C` }, deletedAt: new Date() }),
  ]);
  const [first, second, deleted] = created;
  if (!first || !second || !deleted) {
    throw new Error("Missing list fixtures");
  }
  await runtime.db.insert(rolePermissions).values([
    { roleId: first.id, permission: "retired.read" },
    { roleId: first.id, permission: PERMISSION.USER.CREATE },
  ]);
  const projected = await rpc().client.role.list({ q: `${tag}%_\\` });
  expect(projected.items[0]?.permissions).toStrictEqual(["user.create"]);
  expect(
    (await rpc().client.role.list({ q: `${tag}%_\\` })).items.map((row) => row.id),
  ).toStrictEqual([first.id]);
  expect(
    (await rpc().client.role.list({ q: `中文${tag}` })).items.map((row) => row.id),
  ).toStrictEqual([second.id]);
  const tieTime = "2026-10-07T00:00:00Z";
  await runtime.pool.query("update roles set created_at=$1 where id=any($2::uuid[])", [
    tieTime,
    [first.id, second.id],
  ]);
  const tiedIds = [first.id, second.id].sort();
  expect(
    (await rpc().client.role.list({ q: tag, sort: "createdAt" })).items.map((row) => row.id),
  ).toStrictEqual(tiedIds);
  expect(
    (await rpc().client.role.list({ q: tag, sort: "-createdAt" })).items.map((row) => row.id),
  ).toStrictEqual([...tiedIds].reverse());
  const ordered = [first, second].toSorted((a, b) => a.key.localeCompare(b.key));
  const page = await rpc().client.role.list({ q: tag, page: 99, pageSize: 1, sort: "key" });
  expect(page.pagination).toStrictEqual({
    page: 2,
    pageSize: 1,
    total: 2,
    pageCount: 2,
    hasNextPage: false,
    hasPreviousPage: true,
  });
  expect(page.items.map((row) => row.id)).toStrictEqual([ordered[1]?.id]);
  const deletedPage = await rpc().client.role.list({
    q: tag,
    filter: { combinator: "and", rules: [{ field: "status", operator: "=", value: "deleted" }] },
    page: 99,
    pageSize: 1,
  });
  expect(deletedPage.pagination.total).toBe(1);
  expect(deletedPage.items.map((row) => row.id)).toStrictEqual([deleted.id]);
  const empty = await rpc().client.role.list({ q: crypto.randomUUID(), page: 9 });
  expect(empty).toStrictEqual({
    items: [],
    pagination: {
      page: 1,
      pageSize: 20,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });
});
it("rolls back the new role when its success audit cannot be inserted", async () => {
  const key = crypto.randomUUID();
  await runtime.pool.query(
    "alter table audit_logs add constraint roles_test_audit check (action <> 'role.create') not valid",
  );
  const diagnostics = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { response, requestId } = await raw("create", {
      key,
      name: { en: key },
      permissions: ["role.read"],
    });
    expect(response.status).toBe(500);
    expect(await runtime.db.query.roles.findFirst({ where: { key } })).toBeUndefined();
    expect(await audit(requestId)).toStrictEqual([]);
    expect(diagnostics).toHaveBeenCalledTimes(1);
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint roles_test_audit");
    diagnostics.mockRestore();
  }
});
it("super-administrators hold the full catalog independently of role state", async () => {
  expect((await rpc().client.account.me()).permissions).toStrictEqual(PERMISSIONS);
});

it("requires positive deleted opt-in, then applies the complete role expression", async () => {
  const tag = crypto.randomUUID();
  const first = await seedRole({ name: { en: tag + " A" } });
  await seedRole({ name: { en: tag + " B" } });
  const deleted = await seedRole({ name: { en: tag + " C" }, deletedAt: new Date() });
  const { client } = rpc();
  const included = await client.role.list({
    q: tag,
    page: 99,
    pageSize: 1,
    sort: "key",
    filter: {
      combinator: "or",
      rules: [
        { field: "status", operator: "=", value: "deleted" },
        { field: "status", operator: "=", value: "active" },
      ],
    },
  });
  expect(included.pagination.total).toBe(3);
  expect(included.pagination.page).toBe(3);
  const explicit = await client.role.list({
    q: tag,
    filter: {
      combinator: "and",
      rules: [
        { combinator: "or", rules: [{ field: "status", operator: "in", value: ["deleted"] }] },
      ],
    },
  });
  expect(explicit.items.map((item) => item.id)).toStrictEqual([deleted.id]);
  const contradiction = await client.role.list({
    q: tag,
    filter: {
      combinator: "and",
      rules: [
        { field: "status", operator: "=", value: "deleted" },
        { field: "status", operator: "=", value: "active" },
      ],
    },
  });
  expect(contradiction.items).toStrictEqual([]);
  expect(contradiction.pagination.total).toBe(0);
  const negativeRules = [
    { field: "status", operator: "!=", value: "active" },
    { field: "status", operator: "notIn", value: ["active"] },
  ] as const;
  expect(negativeRules).toHaveLength(2);
  for (const rule of negativeRules) {
    const negative = await client.role.list({
      q: tag,
      filter: {
        combinator: "and",
        rules: [rule.operator === "notIn" ? { ...rule, value: [...rule.value] } : rule],
      },
    });
    expect(negative.items).toStrictEqual([]);
    expect(negative.pagination.total).toBe(0);
  }
  expect((await client.role.list({ q: tag })).items.some((item) => item.id === first.id)).toBe(
    true,
  );
  const cursor = await raw("list", { pagination: "cursor" });
  expect(cursor.response.status).toBe(400);
  expect(await audit(cursor.requestId)).toStrictEqual([]);
});

it("retains omitted languages, clears optional keys and audits only actual returned changes", async () => {
  const key = crypto.randomUUID();
  const initial = { en: "Editor-" + key, "zh-CN": "编辑-" + key };
  const role = await rpc().client.role.create({ key, name: initial, permissions: [] });
  const renamed = rpc();
  await renamed.client.role.update({
    roleId: role.roleId,
    name: { en: "Renamed-" + key },
    permissions: [],
  });
  expect((await rpc().client.role.list({ q: key })).items[0]?.name).toStrictEqual({
    en: "Renamed-" + key,
    "zh-CN": initial["zh-CN"],
  });
  expect((await audit(renamed.requestId))[0]?.details).toStrictEqual({
    changes: { "name.en": { from: initial.en, to: "Renamed-" + key } },
  });
  const cleared = rpc();
  await cleared.client.role.update({
    roleId: role.roleId,
    name: { "zh-CN": null },
    permissions: [],
  });
  expect((await rpc().client.role.list({ q: key })).items[0]?.name).toStrictEqual({
    en: "Renamed-" + key,
  });
  expect((await audit(cleared.requestId))[0]?.details).toStrictEqual({
    changes: { "name.zh-CN": { from: initial["zh-CN"], to: null } },
  });
  const noChange = rpc();
  await noChange.client.role.update({ roleId: role.roleId, name: {}, permissions: [] });
  expect((await audit(noChange.requestId))[0]?.details).toStrictEqual({ changes: {} });
  // Deleting a translation releases only that explicitly stored language's reservation.
  await rpc().client.role.create({
    key: crypto.randomUUID(),
    name: { en: crypto.randomUUID(), "zh-CN": initial["zh-CN"] },
    permissions: [],
  });
  const base = await rpc().client.role.create({
    key: crypto.randomUUID(),
    name: { en: "Fallback-" + key },
    permissions: [],
  });
  await rpc().client.role.create({
    key: crypto.randomUUID(),
    name: { en: crypto.randomUUID(), "zh-CN": "Fallback-" + key },
    permissions: [],
  });
  expect(base).toStrictEqual({ roleId: expect.any(String) });
  const invalid = await raw("update", { roleId: role.roleId, name: { en: null }, permissions: [] });
  expect(invalid.response.status).toBe(400);
  expect(await invalid.response.json()).toMatchObject({
    json: {
      data: { tenon: { data: { issues: [{ path: ["name", "en"], code: "INVALID_TYPE" }] } } },
    },
  });
  expect(await audit(invalid.requestId)).toStrictEqual([]);
});

it("reads SQL-valid historical Unicode names in Role and both User summary modes", async () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const name = { en: "🧩".repeat(40) + suffix, "zh-CN": "🎯".repeat(40) + suffix };
  const role = await seedRole({ name });
  const user = await seedUser();
  await runtime.db.insert(userRoles).values({ roleId: role.id, userId: user.id });
  const client = rpc().client;
  expect((await client.role.list({ q: role.key })).items[0]?.name).toStrictEqual(name);
  const modes = ["offset", "cursor"] as const;
  expect(modes).toHaveLength(2);
  for (const pagination of modes) {
    expect((await client.user.list({ q: user.email, pagination })).items[0]?.roles).toStrictEqual([
      { id: role.id, key: role.key, name },
    ]);
  }
});

it("serializes concurrent per-language patches and retains both languages", async () => {
  const role = await seedRole();
  const held = await runtime.pool.connect();
  await held.query("begin");
  const pid = (await held.query("select pg_backend_pid() as pid")).rows[0].pid;
  await held.query("select id from roles where id=$1 for update", [role.id]);
  try {
    const english = rpc().client.role.update({
      roleId: role.id,
      name: { en: "New-" + role.key },
      permissions: [],
    });
    const chinese = rpc().client.role.update({
      roleId: role.id,
      name: { "zh-CN": "新-" + role.key },
      permissions: [],
    });
    await vi.waitFor(
      async () => {
        expect(
          (
            await runtime.pool.query(
              "select pid from pg_stat_activity where datname=current_database() and wait_event_type='Lock' and query like '%roles%for update%' and pid<>$1",
              [pid],
            )
          ).rowCount,
        ).toBe(2);
      },
      { timeout: 5000 },
    );
    await held.query("commit");
    await Promise.all([english, chinese]);
    expect((await rpc().client.role.list({ q: role.key })).items[0]?.name).toStrictEqual({
      en: "New-" + role.key,
      "zh-CN": "新-" + role.key,
    });
  } finally {
    await held.query("rollback");
    held.release();
  }
});

it("applies same-language updates in the existing lock order with last save winning", async () => {
  const role = await seedRole();
  const held = await runtime.pool.connect();
  await held.query("begin");
  const pid = (await held.query("select pg_backend_pid() as pid")).rows[0].pid;
  await held.query("select id from roles where id=$1 for update", [role.id]);
  try {
    const first = rpc();
    const firstWrite = first.client.role.update({
      roleId: role.id,
      name: { en: "First-" + role.key },
      permissions: [],
    });
    await vi.waitFor(
      async () => {
        expect(
          (
            await runtime.pool.query(
              "select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid))",
              [pid],
            )
          ).rowCount,
        ).toBe(1);
      },
      { timeout: 5000 },
    );
    const second = rpc();
    const secondWrite = second.client.role.update({
      roleId: role.id,
      name: { en: "Second-" + role.key },
      permissions: [],
    });
    await vi.waitFor(
      async () => {
        expect(
          (
            await runtime.pool.query(
              "select pid from pg_stat_activity where datname=current_database() and wait_event_type='Lock' and query like '%roles%for update%' and pid<>$1",
              [pid],
            )
          ).rowCount,
        ).toBe(2);
      },
      { timeout: 5000 },
    );
    await held.query("commit");
    await Promise.all([firstWrite, secondWrite]);
    expect((await rpc().client.role.list({ q: role.key })).items[0]?.name).toStrictEqual({
      en: "Second-" + role.key,
    });
    expect((await audit(second.requestId))[0]?.details).toStrictEqual({
      changes: { "name.en": { from: "First-" + role.key, to: "Second-" + role.key } },
    });
  } finally {
    await held.query("rollback");
    held.release();
  }
});

it("matches translation values and literal text without matching locale keys or JSON syntax", async () => {
  const plain = await seedRole({
    name: { en: "Glyph-" + crypto.randomUUID(), "zh-CN": "文字-" + crypto.randomUUID() },
  });
  const literal = await seedRole({
    name: { en: String.raw`" : {{name}} $t(other) %_\Z` + crypto.randomUUID() },
  });
  const excludedKeywords = ["en", "zh-CN", '"', ":", "{{", "$t(", "%", "_", "\\"];
  expect(excludedKeywords).toHaveLength(9);
  for (const q of excludedKeywords) {
    const result = await rpc().client.role.list({ q, pageSize: 100 });
    expect(result.items.some((row) => row.id === plain.id)).toBe(false);
  }
  for (const q of ["{{name}}", "$t(other)", "%_\\", '" :']) {
    expect((await rpc().client.role.list({ q })).items.some((row) => row.id === literal.id)).toBe(
      true,
    );
  }
});

it("rolls back name patches and permissions when either permissions or the success audit fails", async () => {
  const role = await seedRole({
    name: { en: crypto.randomUUID(), "zh-CN": "保留-" + crypto.randomUUID() },
  });
  await runtime.db.insert(rolePermissions).values({ roleId: role.id, permission: "role.read" });
  const diagnostics = vi.spyOn(console, "error").mockImplementation(() => {});
  const failures = ["permissions", "audit"] as const;
  expect(failures).toHaveLength(2);
  try {
    for (const failure of failures) {
      const table = failure === "permissions" ? "role_permissions" : "audit_logs";
      await runtime.pool.query(
        failure === "permissions"
          ? "alter table role_permissions add constraint role_patch_failure check(permission <> 'user.read') not valid"
          : "alter table audit_logs add constraint role_patch_failure check(action <> 'role.update') not valid",
      );
      try {
        const rejected = await raw("update", {
          roleId: role.id,
          name: { en: crypto.randomUUID(), "zh-CN": null },
          permissions: ["user.read"],
        });
        expect(rejected.response.status).toBe(500);
        expect(
          (await runtime.db.query.roles.findFirst({ where: { id: role.id } }))?.name,
        ).toStrictEqual(role.name);
        expect(
          await runtime.db.query.rolePermissions.findMany({
            columns: { permission: true },
            where: { roleId: role.id },
          }),
        ).toStrictEqual([{ permission: "role.read" }]);
        expect(await audit(rejected.requestId)).toStrictEqual([]);
      } finally {
        await runtime.pool.query(`alter table ${table} drop constraint role_patch_failure`);
      }
    }
    expect(diagnostics).toHaveBeenCalledTimes(2);
  } finally {
    diagnostics.mockRestore();
  }
});
