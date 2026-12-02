import { eq } from "drizzle-orm";
import { beforeAll, expect, inject, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { rolePermissions, roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";
import { PERMISSION } from "@tenon/contracts/permissions";

let runtime: ReturnType<typeof createTestRuntime>;
let admin: Awaited<ReturnType<typeof createAccount>>;
let nextIp = 1;

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  admin = await createAccount(true);
  return async () => {
    await runtime.pool.end();
    await database.drop();
  };
});

async function createAccount(isSuperAdmin = false) {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Undo member", email, password, data: { isSuperAdmin } },
  });
  // Separate IPs keep the native per-IP limiter out of these flows.
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": `198.51.100.${nextIp++}` },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the account fixture to sign in");
  }
  return { id: user.id, cookie: getSessionCookie(response) };
}
// An ordinary administrator may delete users but not assign roles.
async function createDeleter() {
  const actor = await createAccount();
  const role = await seedRole();
  await runtime.db.insert(rolePermissions).values(
    [PERMISSION.USER.READ, PERMISSION.USER.DELETE].map((permission) => ({
      roleId: role.id,
      permission,
    })),
  );
  await runtime.db.insert(userRoles).values({ userId: actor.id, roleId: role.id });
  return actor;
}
function rpc(cookie = admin.cookie, headers: Record<string, string> = {}) {
  const requestId = crypto.randomUUID();
  return {
    requestId,
    client: createRpcClient(runtime.request, { cookie, "x-request-id": requestId, ...headers }),
  };
}
async function seedRole() {
  const key = crypto.randomUUID();
  const [role] = await runtime.db
    .insert(roles)
    .values({ key, name: { en: key } })
    .returning();
  if (!role) {
    throw new Error("Missing role fixture");
  }
  return role;
}
// A member holding two roles, so the deletion removes assignments Undo must bring back.
async function createMember() {
  const member = await createAccount();
  const assigned = [await seedRole(), await seedRole()];
  await rpc().client.user.setRoles({
    userId: member.id,
    roleIds: assigned.map((role) => role.id),
    version: 0,
  });
  return { ...member, roles: assigned, version: 1 };
}
async function readUser(userId: string) {
  return runtime.db.query.users.findFirst({
    columns: { deletedAt: true, version: true },
    where: { id: userId },
  });
}
async function readRoleIds(userId: string) {
  return (
    await runtime.db.query.userRoles.findMany({ columns: { roleId: true }, where: { userId } })
  )
    .map((row) => row.roleId)
    .sort();
}
function readAudit(requestId: string) {
  return runtime.db.query.auditLogs.findMany({ where: { requestId } });
}

it("undoes a deletion with the roles it removed, keeps sessions revoked and audits once", async () => {
  const member = await createMember();
  const deletion = rpc();
  const deleted = await deletion.client.user.delete({ userId: member.id });
  expect(deleted).toStrictEqual({ userId: member.id, version: member.version + 1 });
  const [deleteAudit] = await readAudit(deletion.requestId);
  const keys = member.roles.map((role) => role.key).sort();
  expect(deleteAudit?.details).toStrictEqual({
    changes: { deleted: { from: false, to: true }, roles: { from: keys, to: [] } },
  });
  const undo = rpc();
  await expect(undo.client.user.undoDelete(deleted)).resolves.toStrictEqual({
    userId: member.id,
  });
  expect(await readUser(member.id)).toStrictEqual({
    deletedAt: null,
    version: deleted.version + 1,
  });
  expect(await readRoleIds(member.id)).toStrictEqual(member.roles.map((role) => role.id).sort());
  await expect(rpc(member.cookie).client.account.me()).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
  expect(await readAudit(undo.requestId)).toMatchObject([
    {
      actorId: admin.id,
      action: "user.undoDelete",
      targetType: "user",
      targetId: member.id,
      outcome: "success",
      details: {
        changes: { deleted: { from: true, to: false }, roles: { from: [], to: keys } },
        undoneAuditId: deleteAudit?.id,
      },
    },
  ]);
  // Restore from the Deleted view keeps bringing back no roles.
  await rpc().client.user.delete({ userId: member.id });
  await rpc().client.user.restore({ userId: member.id });
  expect(await readRoleIds(member.id)).toStrictEqual([]);
});

it("records no roles when the deletion removed none", async () => {
  const member = await createAccount();
  const deleted = await rpc().client.user.delete({ userId: member.id });
  const undo = rpc();
  await undo.client.user.undoDelete(deleted);
  expect((await readAudit(undo.requestId))[0]?.details).toMatchObject({
    changes: { deleted: { from: true, to: false } },
  });
  expect(await readRoleIds(member.id)).toStrictEqual([]);
});

it("rejects an undo after the user changed since the deletion without writing", async () => {
  const member = await createMember();
  const first = await rpc().client.user.delete({ userId: member.id });
  await rpc().client.user.restore({ userId: member.id });
  const restored = rpc();
  await expect(restored.client.user.undoDelete(first)).rejects.toMatchObject({
    code: "USER_STATE_CONFLICT",
  });
  const second = await rpc().client.user.delete({ userId: member.id });
  const before = await readUser(member.id);
  const stale = rpc();
  await expect(stale.client.user.undoDelete(first)).rejects.toMatchObject({
    code: "EDIT_CONFLICT",
  });
  expect(await readUser(member.id)).toStrictEqual(before);
  expect(await readRoleIds(member.id)).toStrictEqual([]);
  for (const [requestId, errorCode] of [
    [restored.requestId, "USER_STATE_CONFLICT"],
    [stale.requestId, "EDIT_CONFLICT"],
  ] as const) {
    expect(await readAudit(requestId)).toMatchObject([
      { action: "user.undoDelete", targetId: member.id, outcome: "failure", errorCode },
    ]);
  }
  // The second deletion removed no roles, so its own undo brings back none.
  await rpc().client.user.undoDelete(second);
  expect(await readRoleIds(member.id)).toStrictEqual([]);
});

it("lets only the deleting actor undo, so a delete-only administrator cannot regain roles", async () => {
  const member = await createMember();
  const deleted = await rpc().client.user.delete({ userId: member.id });
  const deleter = await createDeleter();
  const otherAdmin = await createAccount(true);
  const before = await readUser(member.id);
  for (const actor of [deleter, otherAdmin]) {
    const attempt = rpc(actor.cookie);
    await expect(attempt.client.user.undoDelete(deleted)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await readAudit(attempt.requestId)).toMatchObject([
      { action: "user.undoDelete", outcome: "failure", errorCode: "FORBIDDEN" },
    ]);
  }
  expect(await readUser(member.id)).toStrictEqual(before);
  expect(await readRoleIds(member.id)).toStrictEqual([]);
  // The same delete-only administrator undoes its own deletion, roles included.
  const own = await createMember();
  const ownDeletion = await rpc(deleter.cookie).client.user.delete({ userId: own.id });
  await expect(rpc(deleter.cookie).client.user.undoDelete(ownDeletion)).resolves.toStrictEqual({
    userId: own.id,
  });
  expect(await readRoleIds(own.id)).toStrictEqual(own.roles.map((role) => role.id).sort());
});

it("rejects an undo with no recorded deletion", async () => {
  const member = await createAccount();
  await runtime.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, member.id));
  const attempt = rpc();
  await expect(
    attempt.client.user.undoDelete({ userId: member.id, version: 0 }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await readUser(member.id)).toMatchObject({ version: 0 });
});

it("rejects the whole undo when a removed role was deleted since", async () => {
  const member = await createMember();
  const deleted = await rpc().client.user.delete({ userId: member.id });
  const [gone] = member.roles;
  if (!gone) {
    throw new Error("Missing role fixture");
  }
  await rpc().client.role.delete({ roleId: gone.id });
  const before = await readUser(member.id);
  const attempt = rpc();
  await expect(attempt.client.user.undoDelete(deleted)).rejects.toMatchObject({
    code: "ROLE_STATE_CONFLICT",
  });
  expect(await readUser(member.id)).toStrictEqual(before);
  expect(before?.deletedAt).not.toBeNull();
  expect(await readRoleIds(member.id)).toStrictEqual([]);
  expect(await readAudit(attempt.requestId)).toMatchObject([
    { action: "user.undoDelete", outcome: "failure", errorCode: "ROLE_STATE_CONFLICT" },
  ]);
});

it("rejects the whole undo when a removed role no longer exists", async () => {
  const member = await createMember();
  const deleted = await rpc().client.user.delete({ userId: member.id });
  const [gone] = member.roles;
  if (!gone) {
    throw new Error("Missing role fixture");
  }
  // No procedure removes a role row; database maintenance can.
  await runtime.db.delete(roles).where(eq(roles.id, gone.id));
  const attempt = rpc();
  await expect(attempt.client.user.undoDelete(deleted)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect((await readUser(member.id))?.deletedAt).not.toBeNull();
  expect(await readRoleIds(member.id)).toStrictEqual([]);
});

it("replays a keyed delete with its version and a keyed undo with its ACK", async () => {
  const member = await createMember();
  const deleteKey = crypto.randomUUID();
  const deletion = rpc(admin.cookie, { "idempotency-key": deleteKey });
  const deleted = await deletion.client.user.delete({ userId: member.id });
  const deleteReplay = rpc(admin.cookie, { "idempotency-key": deleteKey });
  await expect(deleteReplay.client.user.delete({ userId: member.id })).resolves.toStrictEqual(
    deleted,
  );
  const undoKey = crypto.randomUUID();
  const undo = rpc(admin.cookie, { "idempotency-key": undoKey });
  await undo.client.user.undoDelete(deleted);
  const after = await readUser(member.id);
  const undoReplay = rpc(admin.cookie, { "idempotency-key": undoKey });
  await expect(undoReplay.client.user.undoDelete(deleted)).resolves.toStrictEqual({
    userId: member.id,
  });
  expect(await readUser(member.id)).toStrictEqual(after);
  expect(await readAudit(deleteReplay.requestId)).toStrictEqual([]);
  expect(await readAudit(undoReplay.requestId)).toStrictEqual([]);
});
