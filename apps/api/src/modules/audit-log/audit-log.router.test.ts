import { eq } from "drizzle-orm";
import { beforeAll, expect, inject, it } from "vite-plus/test";
import type { z } from "zod";

import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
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
import { orpcContract } from "@tenon/contracts";
import type { auditLogSearchConfig } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";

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
    .values({ roleId: role.id, permission: PERMISSION.AUDIT_LOG.READ });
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
      name: "Operation log actor",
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
      "x-real-ip": "198.51.100.28",
      "user-agent": "Operation log regression",
    }),
  };
}
type ListInput = Omit<z.input<typeof auditLogSearchConfig.cursorInput>, "pagination">;
type ListFilter = NonNullable<ListInput["filter"]>;
type ListRule = ListFilter["rules"][number];
async function list(input: ListInput, cookie = actors.admin.cookie) {
  return await rpc(cookie).client.auditLog.list({ ...input, pagination: "cursor" });
}
// The audit table is shared by every test here, so listings select only the test's own actors.
function byActors(actorIds: string[], ...rules: ListRule[]): ListFilter {
  return {
    combinator: "and",
    rules: [{ field: "actorId", operator: "in", value: actorIds }, ...rules],
  };
}
// Raw requests exercise invalid input and wire error status/code independently of the client.
async function raw(
  operation: string,
  input: unknown,
  cookie: string | undefined = actors.admin.cookie,
) {
  const requestId = crypto.randomUUID();
  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/api/rpc/auditLog/${operation}`, {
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
    .values({ name: "Recorded actor", email: `${crypto.randomUUID()}@example.test`, ...fields })
    .returning();
  if (!user) {
    throw new Error("Missing user fixture");
  }
  return user;
}
// Records insert in order, so equal timestamps still receive increasing UUIDv7 identifiers.
async function seedRecords(
  records: (Partial<typeof auditLogs.$inferInsert> & { actorId: string })[],
) {
  const seeded = [];
  for (const record of records) {
    const [row] = await runtime.db
      .insert(auditLogs)
      .values({
        action: "user.update",
        targetType: "user",
        outcome: "success",
        requestId: crypto.randomUUID(),
        ...record,
      })
      .returning();
    if (!row) {
      throw new Error("Missing audit fixture");
    }
    seeded.push(row);
  }
  return seeded;
}
function audit(requestId: string) {
  return runtime.db.query.auditLogs.findMany({ where: { requestId } });
}
function getIds(page: { items: { id: string }[] }) {
  return page.items.map((item) => item.id);
}

const OPERATIONS = {
  list: { pagination: "cursor" },
  getTarget: { targetId: crypto.randomUUID() },
} as const;
it("admits only audit-log readers and super administrators, without recording reads", async () => {
  const cases = [
    [undefined, "UNAUTHORIZED", 10001, 401],
    [actors.ordinary.cookie, "FORBIDDEN", 10002, 403],
    [actors.pending.cookie, "PASSWORD_SETUP_REQUIRED", 11002, 403],
    [actors.disabled.cookie, "ACCOUNT_DISABLED", 11001, 403],
    [actors.deleted.cookie, "UNAUTHORIZED", 10001, 401],
  ] as const;
  expect(Object.keys(OPERATIONS).sort()).toStrictEqual(Object.keys(orpcContract.auditLog).sort());
  expect(Object.keys(OPERATIONS)).toHaveLength(2);
  expect(cases).toHaveLength(5);
  for (const [cookie, code, codeNumber, status] of cases) {
    for (const [operation, input] of Object.entries(OPERATIONS)) {
      const { response, requestId } = await raw(operation, input, cookie ?? "");
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({
        json: { code, data: { tenon: { code, codeNumber } } },
      });
      expect(await audit(requestId)).toStrictEqual([]);
    }
  }
  for (const cookie of [actors.reader.cookie, actors.admin.cookie]) {
    const listed = await raw("list", { pagination: "cursor", pageSize: 1 }, cookie);
    expect(listed.response.status).toBe(200);
    expect(await listed.response.json()).toMatchObject({
      json: { items: expect.any(Array), pagination: { pageSize: 1 } },
    });
    const target = await raw("getTarget", OPERATIONS.getTarget, cookie);
    expect(target.response.status).toBe(200);
    expect(await target.response.json()).toMatchObject({ json: null });
    for (const { requestId } of [listed, target]) {
      expect(await audit(requestId)).toStrictEqual([]);
    }
  }
});

// A filter can leave only records stored on the other side, so the scope's name never comes from them.
it("reads the scoped user or role by ID, deleted rows included, and null for any other ID", async () => {
  const user = await seedUser({ name: "Scoped member", deletedAt: new Date() });
  const role = await seedRole({ name: { en: "Scoped role" } });
  const { client } = rpc();
  expect(await client.auditLog.getTarget({ targetId: user.id.toUpperCase() })).toStrictEqual({
    type: "user",
    name: "Scoped member",
    email: user.email,
    deleted: true,
  });
  expect(await client.auditLog.getTarget({ targetId: role.id })).toStrictEqual({
    type: "role",
    key: role.key,
    name: { en: "Scoped role" },
    deleted: false,
  });
  expect(await client.auditLog.getTarget({ targetId: crypto.randomUUID() })).toBeNull();
});

// Contracts tests own the other schema rejections; these two are the endpoint's own rules.
it("rejects offset paging and a non-UUID target scope before audit", async () => {
  const invalidInputs = [{ pagination: "offset" }, { pagination: "cursor", targetId: "user-1" }];
  expect(invalidInputs).toHaveLength(2);
  for (const input of invalidInputs) {
    const { response, requestId } = await raw("list", input);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ json: { code: "BAD_REQUEST" } });
    expect(await audit(requestId)).toStrictEqual([]);
  }
});

it("walks newest-first cursor pages forwards and backwards with id tie-breaking", async () => {
  const actor = await seedUser();
  const [oldest, middle, tiedFirst, tiedSecond, newest] = await seedRecords(
    [
      "2026-01-01T00:00:00.000001Z",
      "2026-01-02T00:00:00Z",
      "2026-01-03T00:00:00Z",
      "2026-01-03T00:00:00Z",
      "2026-01-04T00:00:00Z",
    ].map((occurredAt) => ({ actorId: actor.id, occurredAt: new Date(occurredAt) })),
  );
  if (!oldest || !middle || !tiedFirst || !tiedSecond || !newest) {
    throw new Error("Missing cursor fixtures");
  }
  const filter = byActors([actor.id]);
  const first = await list({ filter, pageSize: 2 });
  expect(getIds(first)).toStrictEqual([newest.id, tiedSecond.id]);
  expect(first.pagination).toMatchObject({ hasNextPage: true, hasPreviousPage: false });
  const second = await list({ filter, pageSize: 2, after: first.pagination.endCursor ?? "" });
  expect(getIds(second)).toStrictEqual([tiedFirst.id, middle.id]);
  expect(second.pagination).toMatchObject({ hasNextPage: true, hasPreviousPage: true });
  const last = await list({ filter, pageSize: 2, after: second.pagination.endCursor ?? "" });
  expect(getIds(last)).toStrictEqual([oldest.id]);
  expect(last.pagination).toMatchObject({ hasNextPage: false, hasPreviousPage: true });
  const back = await list({ filter, pageSize: 2, before: last.pagination.startCursor ?? "" });
  expect(getIds(back)).toStrictEqual([tiedFirst.id, middle.id]);
  const start = await list({ filter, pageSize: 2, before: back.pagination.startCursor ?? "" });
  expect(getIds(start)).toStrictEqual([newest.id, tiedSecond.id]);
  expect(start.pagination).toMatchObject({ hasNextPage: true, hasPreviousPage: false });
  const ascending = await list({ filter, pageSize: 2, sort: "occurredAt" });
  expect(getIds(ascending)).toStrictEqual([oldest.id, middle.id]);
  expect(first.items[0]?.occurredAt).toBe("2026-01-04T00:00:00.000Z");
  expect(
    await list({ filter, sort: "occurredAt", after: first.pagination.endCursor ?? "" }).catch(
      (error: unknown) => error,
    ),
  ).toMatchObject({ code: "BAD_REQUEST" });
});

it("applies action, target type, outcome and half-open date filters to own records", async () => {
  const actor = await seedUser();
  const [created, deleted, disabled] = await seedRecords([
    {
      actorId: actor.id,
      action: "user.create",
      occurredAt: new Date("2026-02-01T00:00:00Z"),
    },
    {
      actorId: actor.id,
      action: "role.delete",
      targetType: "role",
      targetId: crypto.randomUUID(),
      outcome: "failure",
      errorCode: "ROLE_STATE_CONFLICT",
      occurredAt: new Date("2026-02-02T00:00:00Z"),
    },
    {
      actorId: actor.id,
      action: "user.disable",
      occurredAt: new Date("2026-02-03T00:00:00Z"),
    },
  ]);
  if (!created || !deleted || !disabled) {
    throw new Error("Missing filter fixtures");
  }
  const cases: [ListRule, (typeof created)[]][] = [
    [
      { field: "action", operator: "in", value: ["user.create", "role.delete"] },
      [deleted, created],
    ],
    [{ field: "action", operator: "notIn", value: ["user.create"] }, [disabled, deleted]],
    [{ field: "action", operator: "=", value: "user.disable" }, [disabled]],
    [{ field: "targetType", operator: "=", value: "role" }, [deleted]],
    [{ field: "targetType", operator: "!=", value: "role" }, [disabled, created]],
    [{ field: "outcome", operator: "=", value: "failure" }, [deleted]],
    [{ field: "outcome", operator: "in", value: ["success"] }, [disabled, created]],
    [
      {
        field: "occurredAt",
        operator: "between",
        value: ["2026-02-02T00:00:00Z", "2026-02-03T00:00:00Z"],
      },
      [deleted],
    ],
    [
      { field: "occurredAt", operator: ">=", value: "2026-02-02T00:00:00+00:00" },
      [disabled, deleted],
    ],
  ];
  expect(cases).toHaveLength(9);
  for (const [rule, expected] of cases) {
    const page = await list({ filter: byActors([actor.id], rule) });
    expect(getIds(page)).toStrictEqual(expected.map((record) => record.id));
  }
  const failure = await list({
    filter: byActors([actor.id], { field: "outcome", operator: "=", value: "failure" }),
  });
  expect(failure.items[0]).toMatchObject({
    action: "role.delete",
    targetType: "role",
    outcome: "failure",
    errorCode: "ROLE_STATE_CONFLICT",
    target: null,
  });
});

it("filters actors by reference membership and exclusion within one target scope", async () => {
  const [first, second, third] = [await seedUser(), await seedUser(), await seedUser()];
  const targetId = crypto.randomUUID();
  const [byFirst, bySecond, byThird] = await seedRecords(
    [first, second, third].map((actor) => ({ actorId: actor.id, targetId })),
  );
  if (!byFirst || !bySecond || !byThird) {
    throw new Error("Missing actor fixtures");
  }
  const included = await list({
    targetId,
    filter: {
      combinator: "and",
      rules: [{ field: "actorId", operator: "in", value: [first.id, third.id] }],
    },
  });
  expect(getIds(included)).toStrictEqual([byThird.id, byFirst.id]);
  const excluded = await list({
    targetId,
    filter: {
      combinator: "and",
      rules: [{ field: "actorId", operator: "notIn", value: [first.id] }],
    },
  });
  expect(getIds(excluded)).toStrictEqual([byThird.id, bySecond.id]);
  const grouped = await list({
    targetId,
    filter: {
      combinator: "or",
      rules: [
        { field: "actorId", operator: "in", value: [second.id] },
        {
          combinator: "and",
          rules: [{ field: "actorId", operator: "notIn", value: [first.id, second.id] }],
        },
      ],
    },
  });
  expect(getIds(grouped)).toStrictEqual([byThird.id, bySecond.id]);
});

it("matches the keyword literally against current actor names and emails", async () => {
  const token = crypto.randomUUID();
  const literal = await seedUser({
    name: `${token} 100%_done`,
    email: `${token}.literal@example.test`,
  });
  const lookalike = await seedUser({
    name: `${token} 100Xydone`,
    email: `${token}.lookalike@example.test`,
  });
  const [byLiteral, byLookalike] = await seedRecords([
    { actorId: literal.id },
    { actorId: lookalike.id },
  ]);
  if (!byLiteral || !byLookalike) {
    throw new Error("Missing keyword fixtures");
  }
  const own = byActors([literal.id, lookalike.id]);
  const cases: [string, (typeof byLiteral)[]][] = [
    [token, [byLookalike, byLiteral]],
    ["100%_", [byLiteral]],
    ["0X", [byLookalike]],
    [`${token}.LOOKALIKE@`, [byLookalike]],
    ["literal@example", [byLiteral]],
    ["%", [byLiteral]],
    ["missing-keyword", []],
  ];
  expect(cases).toHaveLength(7);
  for (const [q, expected] of cases) {
    expect(getIds(await list({ q, filter: own }))).toStrictEqual(
      expected.map((record) => record.id),
    );
  }
  await runtime.db
    .update(users)
    .set({ name: `${token} renamed actor` })
    .where(eq(users.id, literal.id));
  const renamed = await list({ q: "renamed actor", filter: own });
  expect(renamed.items.map(({ id, actorName }) => ({ id, actorName }))).toStrictEqual([
    { id: byLiteral.id, actorName: `${token} renamed actor` },
  ]);
  expect(getIds(await list({ q: "100%_", filter: own }))).toStrictEqual([]);
});

it("applies the target scope to rows and cursor existence in both directions", async () => {
  const actor = await seedUser();
  const targetId = crypto.randomUUID();
  const otherId = crypto.randomUUID();
  const [olderOther, older, newer, newerOther] = await seedRecords(
    [
      { targetId: otherId, occurredAt: new Date("2026-03-01T00:00:00Z") },
      { targetId, occurredAt: new Date("2026-03-02T00:00:00Z") },
      { targetId, occurredAt: new Date("2026-03-03T00:00:00Z") },
      { targetId: otherId, occurredAt: new Date("2026-03-04T00:00:00Z") },
    ].map((record) => ({ actorId: actor.id, ...record })),
  );
  if (!olderOther || !older || !newer || !newerOther) {
    throw new Error("Missing scope fixtures");
  }
  const filter = byActors([actor.id]);
  const unscoped = await list({ filter, pageSize: 4 });
  expect(getIds(unscoped)).toStrictEqual([newerOther.id, newer.id, older.id, olderOther.id]);
  const scoped = await list({ filter, targetId, pageSize: 1 });
  expect(getIds(scoped)).toStrictEqual([newer.id]);
  expect(scoped.pagination).toMatchObject({ hasNextPage: true, hasPreviousPage: false });
  const next = await list({
    filter,
    targetId,
    pageSize: 1,
    after: scoped.pagination.endCursor ?? "",
  });
  expect(getIds(next)).toStrictEqual([older.id]);
  expect(next.pagination).toMatchObject({ hasNextPage: false, hasPreviousPage: true });
  // Anchors outside the scope prove that the opposite-side existence check is scoped too.
  const newestCursor = unscoped.pagination.startCursor ?? "";
  const oldestCursor = unscoped.pagination.endCursor ?? "";
  const afterOther = await list({ filter, targetId, pageSize: 5, after: newestCursor });
  expect(getIds(afterOther)).toStrictEqual([newer.id, older.id]);
  expect(afterOther.pagination).toMatchObject({ hasNextPage: false, hasPreviousPage: false });
  const beforeOther = await list({ filter, targetId, pageSize: 5, before: oldestCursor });
  expect(getIds(beforeOther)).toStrictEqual([newer.id, older.id]);
  expect(beforeOther.pagination).toMatchObject({ hasNextPage: false, hasPreviousPage: false });
  const outsideScope = await list({ filter, targetId: crypto.randomUUID() });
  expect(outsideScope.items).toStrictEqual([]);
  expect(outsideScope.pagination).toMatchObject({ hasNextPage: false, hasPreviousPage: false });
});

// One-record pages walk the whole scope, proving rows and cursor existence share the wider scope.
async function walkScope(input: ListInput) {
  const ids: string[] = [];
  let after: string | undefined;
  do {
    const page = await list({ ...input, pageSize: 1, after });
    ids.push(...getIds(page));
    after = page.pagination.hasNextPage ? (page.pagination.endCursor ?? "") : undefined;
  } while (after !== undefined);
  return ids;
}

it("extends a user's target scope to role-side membership records naming them", async () => {
  const actor = await seedUser();
  const member = await seedUser();
  const other = await seedUser();
  const role = await seedRole();
  const records = await seedRecords(
    [
      { targetId: member.id },
      {
        action: "role.addMembers",
        targetType: "role",
        targetId: role.id,
        details: { addedUserIds: [other.id, member.id] },
      },
      {
        action: "role.removeMember",
        targetType: "role",
        targetId: role.id,
        details: { removedUserIds: [member.id] },
      },
      {
        action: "role.delete",
        targetType: "role",
        targetId: role.id,
        details: { changes: { deleted: { from: false, to: true } }, removedUserIds: [member.id] },
      },
      {
        action: "role.undoDelete",
        targetType: "role",
        targetId: role.id,
        details: { changes: { deleted: { from: true, to: false } }, addedUserIds: [member.id] },
      },
      // Out of scope: another member, and a role record that does not change membership.
      {
        action: "role.addMembers",
        targetType: "role",
        targetId: role.id,
        details: { addedUserIds: [other.id] },
      },
      {
        action: "role.update",
        targetType: "role",
        targetId: role.id,
        details: { changes: { permissions: { from: [], to: [] } } },
      },
      { targetId: other.id },
    ].map((record) => ({ actorId: actor.id, ...record })),
  );
  const expected = getIds({ items: records.slice(0, 5) }).reverse();
  const filter = byActors([actor.id]);
  expect(getIds(await list({ filter, targetId: member.id, pageSize: 20 }))).toStrictEqual(expected);
  expect(await walkScope({ filter, targetId: member.id })).toStrictEqual(expected);
  expect(getIds(await list({ filter, targetId: other.id, pageSize: 20 }))).toStrictEqual(
    [records[1]?.id, records[5]?.id, records[7]?.id].reverse(),
  );
});

it("extends a role's target scope to user-side records that changed its assignment", async () => {
  const actor = await seedUser();
  const member = await seedUser();
  const role = await seedRole();
  const otherRole = await seedRole();
  const assignment = (action: string, from: string[], to: string[]) => ({
    action,
    targetId: member.id,
    details: { changes: { roles: { from, to } } },
  });
  const records = await seedRecords(
    [
      { action: "role.update", targetType: "role", targetId: role.id },
      assignment("user.setRoles", [], [role.key]),
      assignment("user.setRoles", [role.key, otherRole.key], [otherRole.key]),
      assignment("user.delete", [role.key], []),
      assignment("user.undoDelete", [], [role.key]),
      // Out of scope: an assignment that kept the role, and assignments of another role only.
      assignment("user.setRoles", [role.key], [role.key, otherRole.key]),
      assignment("user.setRoles", [], [otherRole.key]),
      { action: "role.update", targetType: "role", targetId: otherRole.id },
    ].map((record) => ({ actorId: actor.id, ...record })),
  );
  const expected = getIds({ items: records.slice(0, 5) }).reverse();
  const filter = byActors([actor.id]);
  expect(getIds(await list({ filter, targetId: role.id, pageSize: 20 }))).toStrictEqual(expected);
  expect(await walkScope({ filter, targetId: role.id })).toStrictEqual(expected);
  expect(getIds(await list({ filter, targetId: otherRole.id, pageSize: 20 }))).toStrictEqual(
    [records[5]?.id, records[6]?.id, records[7]?.id].reverse(),
  );
});

it("resolves actors, targets and detail references to current names, including deleted rows", async () => {
  const actor = await signIn(true);
  const token = crypto.randomUUID();
  const password = crypto.randomUUID();
  const write = () => rpc(actor.cookie).client;
  const memberEmail = `${token}.member@example.test`;
  const otherEmail = `${token}.other@example.test`;
  const member = await write().user.create({
    name: `${token} Member`,
    email: memberEmail,
    password,
  });
  const rename = rpc(actor.cookie);
  await rename.client.user.update({ userId: member.userId, name: `${token} Renamed`, version: 0 });
  const other = await write().user.create({ name: `${token} Other`, email: otherEmail, password });
  const role = await write().role.create({
    key: token,
    name: { en: `${token} Editor` },
    permissions: [],
  });
  await expect(
    write().user.create({ name: "Duplicate", email: memberEmail, password }),
  ).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
  await expect(
    write().role.create({ key: token, name: { en: `${token} Duplicate` }, permissions: [] }),
  ).rejects.toMatchObject({ code: "ROLE_KEY_TAKEN" });
  await write().user.setRoles({ userId: member.userId, roleIds: [role.roleId], version: 1 });
  await write().role.addMembers({ roleId: role.roleId, userIds: [other.userId] });
  await write().role.update({
    roleId: role.roleId,
    name: { en: `${token} Renamed role` },
    permissions: [],
    version: 0,
  });
  await write().role.delete({ roleId: role.roleId });
  await write().user.delete({ userId: other.userId });
  await runtime.db
    .update(users)
    .set({ name: `${token} Actor renamed`, deletedAt: new Date() })
    .where(eq(users.id, actor.id));

  const page = await list({
    pageSize: 20,
    filter: byActors([actor.id]),
  });
  const memberTarget = {
    type: "user",
    name: `${token} Renamed`,
    email: memberEmail,
    deleted: false,
  } as const;
  const otherTarget = { type: "user", name: `${token} Other`, email: otherEmail, deleted: true };
  const roleTarget = {
    type: "role",
    key: token,
    name: { en: `${token} Renamed role` },
    deleted: true,
  } as const;
  const removedUserIds = [member.userId, other.userId].sort();
  const userReferences = new Map([
    [
      member.userId,
      { id: member.userId, name: `${token} Renamed`, email: memberEmail, deleted: false },
    ],
    [other.userId, { id: other.userId, name: `${token} Other`, email: otherEmail, deleted: true }],
  ]);
  const noReferences = { users: [], roles: [] };
  expect(
    page.items
      .filter((item) => item.action !== "user.signIn")
      .map(({ action, outcome, errorCode, targetId, target, details, references }) => ({
        action,
        outcome,
        errorCode,
        targetId,
        target,
        details,
        references,
      })),
  ).toStrictEqual([
    {
      action: "user.delete",
      outcome: "success",
      errorCode: null,
      targetId: other.userId,
      target: otherTarget,
      details: { changes: { deleted: { from: false, to: true } } },
      references: noReferences,
    },
    {
      action: "role.delete",
      outcome: "success",
      errorCode: null,
      targetId: role.roleId,
      target: roleTarget,
      details: { removedUserIds, changes: { deleted: { from: false, to: true } } },
      references: { users: removedUserIds.map((id) => userReferences.get(id)), roles: [] },
    },
    {
      action: "role.update",
      outcome: "success",
      errorCode: null,
      targetId: role.roleId,
      target: roleTarget,
      details: {
        changes: { "name.en": { from: `${token} Editor`, to: `${token} Renamed role` } },
      },
      references: noReferences,
    },
    {
      action: "role.addMembers",
      outcome: "success",
      errorCode: null,
      targetId: role.roleId,
      target: roleTarget,
      details: { addedUserIds: [other.userId], changes: {} },
      references: { users: [userReferences.get(other.userId)], roles: [] },
    },
    {
      action: "user.setRoles",
      outcome: "success",
      errorCode: null,
      targetId: member.userId,
      target: memberTarget,
      details: { changes: { roles: { from: [], to: [token] } } },
      references: {
        users: [],
        roles: [{ key: token, name: { en: `${token} Renamed role` }, deleted: true }],
      },
    },
    {
      action: "role.create",
      outcome: "failure",
      errorCode: "ROLE_KEY_TAKEN",
      targetId: null,
      target: null,
      details: { key: token },
      references: noReferences,
    },
    {
      action: "user.create",
      outcome: "failure",
      errorCode: "EMAIL_TAKEN",
      targetId: null,
      target: null,
      details: { email: memberEmail },
      references: noReferences,
    },
    {
      action: "role.create",
      outcome: "success",
      errorCode: null,
      targetId: role.roleId,
      target: roleTarget,
      details: {
        changes: {
          key: { from: null, to: token },
          "name.en": { from: null, to: `${token} Editor` },
          permissions: { from: null, to: [] },
        },
      },
      references: noReferences,
    },
    {
      action: "user.create",
      outcome: "success",
      errorCode: null,
      targetId: other.userId,
      target: otherTarget,
      details: {
        changes: {
          name: { from: null, to: `${token} Other` },
          email: { from: null, to: otherEmail },
          passwordSetupRequired: { from: null, to: true },
        },
      },
      references: noReferences,
    },
    {
      action: "user.update",
      outcome: "success",
      errorCode: null,
      targetId: member.userId,
      target: memberTarget,
      details: { changes: { name: { from: `${token} Member`, to: `${token} Renamed` } } },
      references: noReferences,
    },
    {
      action: "user.create",
      outcome: "success",
      errorCode: null,
      targetId: member.userId,
      target: memberTarget,
      details: {
        changes: {
          name: { from: null, to: `${token} Member` },
          email: { from: null, to: memberEmail },
          passwordSetupRequired: { from: null, to: true },
        },
      },
      references: noReferences,
    },
  ]);
  for (const item of page.items.filter((row) => row.action !== "user.signIn")) {
    expect(item).toMatchObject({
      actorId: actor.id,
      actorName: `${token} Actor renamed`,
      actorDeleted: true,
      ipAddress: "198.51.100.28",
      userAgent: "Operation log regression",
    });
  }
  expect(page.items.find((item) => item.action === "user.update")?.requestId).toBe(
    rename.requestId,
  );
  expect(Object.keys(page.items[0] ?? {}).sort()).toStrictEqual(
    [
      "id",
      "occurredAt",
      "action",
      "targetType",
      "targetId",
      "target",
      "outcome",
      "errorCode",
      "actorId",
      "actorName",
      "actorEmail",
      "actorDeleted",
      "requestId",
      "ipAddress",
      "userAgent",
      "details",
      "references",
    ].sort(),
  );
});

it("reads historical setup and current welcome and reset email audit details", async () => {
  const actor = await seedUser();
  await seedRecords([
    {
      actorId: actor.id,
      action: "user.sendSetupEmail",
      details: { setupEmailRequested: true },
    },
    {
      actorId: actor.id,
      action: "user.sendWelcomeEmail",
      details: { welcomeEmailRequested: true },
    },
    {
      actorId: actor.id,
      action: "user.resetPassword",
      details: { passwordResetEmailRequested: true },
    },
  ]);
  const page = await list({ filter: byActors([actor.id]) });
  expect(page.items).toHaveLength(3);
  expect(page.items.map(({ action, details }) => ({ action, details }))).toEqual(
    expect.arrayContaining([
      { action: "user.sendSetupEmail", details: { setupEmailRequested: true } },
      { action: "user.sendWelcomeEmail", details: { welcomeEmailRequested: true } },
      { action: "user.resetPassword", details: { passwordResetEmailRequested: true } },
    ]),
  );
});

it("returns historical change keys generically, drops unknown extras and tolerates missing targets", async () => {
  const actor = await seedUser();
  const role = await seedRole({ name: { en: "Legacy role" } });
  const missingTargetId = crypto.randomUUID();
  const [legacy, orphan] = await seedRecords([
    {
      actorId: actor.id,
      action: "role.create",
      targetType: "role",
      targetId: role.id,
      details: {
        changes: {
          key: { from: null, to: role.key },
          nameEn: { from: null, to: "Legacy role" },
          permissions: { from: null, to: [] },
        },
        legacyNote: "dropped on read",
      },
    },
    {
      actorId: actor.id,
      action: "user.update",
      targetType: "user",
      targetId: missingTargetId,
      details: { changes: { name: { from: "Before", to: "After" } } },
    },
  ]);
  if (!legacy || !orphan) {
    throw new Error("Missing legacy fixtures");
  }
  const page = await list({
    filter: byActors([actor.id]),
  });
  expect(page.items.map(({ id, target, details }) => ({ id, target, details }))).toStrictEqual([
    {
      id: orphan.id,
      target: null,
      details: { changes: { name: { from: "Before", to: "After" } } },
    },
    {
      id: legacy.id,
      target: { type: "role", key: role.key, name: { en: "Legacy role" }, deleted: false },
      details: {
        changes: {
          key: { from: null, to: role.key },
          nameEn: { from: null, to: "Legacy role" },
          permissions: { from: null, to: [] },
        },
      },
    },
  ]);
  expect(page.items[0]?.targetId).toBe(missingTargetId);
  expect(
    await runtime.db.query.auditLogs.findFirst({
      columns: { details: true },
      where: { id: legacy.id },
    }),
  ).toMatchObject({ details: { legacyNote: "dropped on read" } });
});
