import { inArray } from "drizzle-orm";
import { beforeAll, expect, inject, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { roles } from "#/infra/db/schema/role.table.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let admin: Awaited<ReturnType<typeof signIn>>;
let nextIp = 1;

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  admin = await signIn();
  return async () => {
    await runtime.pool.end();
    await database.drop();
  };
});

async function signIn() {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Undo administrator", email, password, data: { isSuperAdmin: true } },
  });
  // Separate IPs keep the native per-IP limiter out of these flows.
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": `203.0.113.${nextIp++}` },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the administrator fixture to sign in");
  }
  return { id: user.id, cookie: getSessionCookie(response) };
}
function rpc(cookie = admin.cookie, headers: Record<string, string> = {}) {
  const requestId = crypto.randomUUID();
  return {
    requestId,
    client: createRpcClient(runtime.request, { cookie, "x-request-id": requestId, ...headers }),
  };
}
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
// A role with two members, so the deletion removes memberships Undo must bring back.
async function createRoleWithMembers() {
  const role = await seedRole();
  const members = [await seedUser(), await seedUser()];
  const userIds = members.map((member) => member.id).sort();
  await rpc().client.role.addMembers({ roleId: role.id, userIds });
  return { roleId: role.id, userIds };
}
async function readRole(roleId: string) {
  return runtime.db.query.roles.findFirst({
    columns: { deletedAt: true, version: true },
    where: { id: roleId },
  });
}
async function readMemberIds(roleId: string) {
  return (
    await runtime.db.query.userRoles.findMany({ columns: { userId: true }, where: { roleId } })
  )
    .map((row) => row.userId)
    .sort();
}
async function readVersions(userIds: string[]) {
  return (
    await runtime.db
      .select({ id: users.id, version: users.version })
      .from(users)
      .where(inArray(users.id, userIds))
  ).sort((a, b) => a.id.localeCompare(b.id));
}
function readAudit(requestId: string) {
  return runtime.db.query.auditLogs.findMany({ where: { requestId } });
}

it("undoes a deletion with the members it removed, moving their versions, and audits once", async () => {
  const { roleId, userIds } = await createRoleWithMembers();
  const deletion = rpc();
  const deleted = await deletion.client.role.delete({ roleId });
  expect(deleted).toStrictEqual({ roleId, version: 1 });
  const [deleteAudit] = await readAudit(deletion.requestId);
  expect(deleteAudit?.details).toMatchObject({ removedUserIds: userIds });
  const undo = rpc();
  await expect(undo.client.role.undoDelete(deleted)).resolves.toStrictEqual({ roleId });
  expect(await readRole(roleId)).toStrictEqual({ deletedAt: null, version: 2 });
  expect(await readMemberIds(roleId)).toStrictEqual(userIds);
  // Added, removed by the deletion, added back by Undo.
  expect(await readVersions(userIds)).toStrictEqual(userIds.map((id) => ({ id, version: 3 })));
  expect(await readAudit(undo.requestId)).toMatchObject([
    {
      actorId: admin.id,
      action: "role.undoDelete",
      targetType: "role",
      targetId: roleId,
      outcome: "success",
      details: {
        changes: { deleted: { from: true, to: false } },
        addedUserIds: userIds,
        undoneAuditId: deleteAudit?.id,
      },
    },
  ]);
  // Restore from the Deleted view keeps bringing back no members.
  await rpc().client.role.delete({ roleId });
  await rpc().client.role.restore({ roleId });
  expect(await readMemberIds(roleId)).toStrictEqual([]);
});

it("rejects the whole undo when a former member was deleted since", async () => {
  const { roleId, userIds } = await createRoleWithMembers();
  const deleted = await rpc().client.role.delete({ roleId });
  const [, gone] = userIds;
  if (!gone) {
    throw new Error("Missing member fixture");
  }
  await rpc().client.user.delete({ userId: gone });
  const roleBefore = await readRole(roleId);
  const versionsBefore = await readVersions(userIds);
  const attempt = rpc();
  await expect(attempt.client.role.undoDelete(deleted)).rejects.toMatchObject({
    code: "USER_STATE_CONFLICT",
  });
  expect(await readRole(roleId)).toStrictEqual(roleBefore);
  expect(await readMemberIds(roleId)).toStrictEqual([]);
  expect(await readVersions(userIds)).toStrictEqual(versionsBefore);
  expect(await readAudit(attempt.requestId)).toMatchObject([
    { action: "role.undoDelete", outcome: "failure", errorCode: "USER_STATE_CONFLICT" },
  ]);
});

it("rejects an undo after the role changed since the deletion without writing", async () => {
  const { roleId } = await createRoleWithMembers();
  const first = await rpc().client.role.delete({ roleId });
  await rpc().client.role.restore({ roleId });
  const restored = rpc();
  await expect(restored.client.role.undoDelete(first)).rejects.toMatchObject({
    code: "ROLE_STATE_CONFLICT",
  });
  await rpc().client.role.delete({ roleId });
  const before = await readRole(roleId);
  const stale = rpc();
  await expect(stale.client.role.undoDelete(first)).rejects.toMatchObject({
    code: "EDIT_CONFLICT",
  });
  expect(await readRole(roleId)).toStrictEqual(before);
  for (const [requestId, errorCode] of [
    [restored.requestId, "ROLE_STATE_CONFLICT"],
    [stale.requestId, "EDIT_CONFLICT"],
  ] as const) {
    expect(await readAudit(requestId)).toMatchObject([
      { action: "role.undoDelete", targetId: roleId, outcome: "failure", errorCode },
    ]);
  }
});

it("lets only the deleting administrator undo, and needs a recorded deletion", async () => {
  const { roleId } = await createRoleWithMembers();
  const deleted = await rpc().client.role.delete({ roleId });
  const before = await readRole(roleId);
  const other = rpc((await signIn()).cookie);
  await expect(other.client.role.undoDelete(deleted)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await readRole(roleId)).toStrictEqual(before);
  expect(await readMemberIds(roleId)).toStrictEqual([]);
  expect(await readAudit(other.requestId)).toMatchObject([
    { action: "role.undoDelete", outcome: "failure", errorCode: "FORBIDDEN" },
  ]);
  const unrecorded = await seedRole({ deletedAt: new Date() });
  await expect(
    rpc().client.role.undoDelete({ roleId: unrecorded.id, version: 0 }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await readRole(unrecorded.id)).toMatchObject({ version: 0 });
});

it("replays a keyed delete with its version and a keyed undo with its ACK", async () => {
  const { roleId, userIds } = await createRoleWithMembers();
  const deleteKey = crypto.randomUUID();
  const deleted = await rpc(admin.cookie, { "idempotency-key": deleteKey }).client.role.delete({
    roleId,
  });
  const deleteReplay = rpc(admin.cookie, { "idempotency-key": deleteKey });
  await expect(deleteReplay.client.role.delete({ roleId })).resolves.toStrictEqual(deleted);
  const undoKey = crypto.randomUUID();
  await rpc(admin.cookie, { "idempotency-key": undoKey }).client.role.undoDelete(deleted);
  const after = await readVersions(userIds);
  const undoReplay = rpc(admin.cookie, { "idempotency-key": undoKey });
  await expect(undoReplay.client.role.undoDelete(deleted)).resolves.toStrictEqual({ roleId });
  expect(await readRole(roleId)).toStrictEqual({ deletedAt: null, version: 2 });
  expect(await readVersions(userIds)).toStrictEqual(after);
  expect(await readAudit(deleteReplay.requestId)).toStrictEqual([]);
  expect(await readAudit(undoReplay.requestId)).toStrictEqual([]);
});
