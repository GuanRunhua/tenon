import { beforeAll, expect, inject, it } from "vite-plus/test";

import { roles } from "#/infra/db/schema/role.table.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";
import { createTotpCode } from "#test/two-factor.ts";
import { INITIAL_EDIT_VERSION } from "@tenon/contracts";

let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;
let nextIp = 1;

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  cookie = (await createAccount(true)).cookie;
  return async () => {
    await runtime.pool.end();
    await database.drop();
  };
});

// Separate IPs keep the native per-IP limiter out of these flows.
function auth(path: string, body: unknown, sessionCookie = "") {
  return runtime.request(
    createAuthRequest(`/api/auth${path}`, body, {
      cookie: sessionCookie,
      "x-real-ip": `198.51.100.${nextIp++}`,
    }),
  );
}
async function createAccount(isSuperAdmin = false) {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Version member", email, password, data: { isSuperAdmin } },
  });
  const response = await auth("/sign-in/email", { email, password });
  if (response.status !== 200) {
    throw new Error("Expected the account fixture to sign in");
  }
  return { id: user.id, email, password, cookie: getSessionCookie(response) };
}
function rpc(headers: Record<string, string> = {}) {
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
async function readRow(email: string) {
  return (await rpc().client.user.list({ q: email })).items[0];
}
async function readRoleIds(userId: string) {
  return (
    await runtime.db.query.userRoles.findMany({ columns: { roleId: true }, where: { userId } })
  ).map((row) => row.roleId);
}

it("rejects a rename and an assignment based on an older version without writing", async () => {
  const email = `${crypto.randomUUID()}@example.test`;
  const { userId } = await rpc().client.user.create({
    name: "Created",
    email,
    password: crypto.randomUUID(),
  });
  expect((await readRow(email))?.version).toBe(INITIAL_EDIT_VERSION);
  await rpc().client.user.update({ userId, name: "Renamed by B", version: INITIAL_EDIT_VERSION });
  const role = await seedRole();
  const staleRename = rpc();
  await expect(
    staleRename.client.user.update({ userId, name: "Renamed by A", version: INITIAL_EDIT_VERSION }),
  ).rejects.toMatchObject({ code: "EDIT_CONFLICT" });
  // The create dialog's assignment stage sends the initial version.
  const staleAssignment = rpc();
  await expect(
    staleAssignment.client.user.setRoles({
      userId,
      roleIds: [role.id],
      version: INITIAL_EDIT_VERSION,
    }),
  ).rejects.toMatchObject({ code: "EDIT_CONFLICT" });
  for (const [action, requestId] of [
    ["user.update", staleRename.requestId],
    ["user.setRoles", staleAssignment.requestId],
  ] as const) {
    expect(await runtime.db.query.auditLogs.findMany({ where: { requestId } })).toMatchObject([
      { action, targetId: userId, outcome: "failure", errorCode: "EDIT_CONFLICT", details: {} },
    ]);
  }
  expect(await readRow(email)).toMatchObject({ name: "Renamed by B", roles: [], version: 1 });
  // Command-style actions carry no version, so a list read before the rename still disables.
  await rpc().client.user.disable({ userId });
  await rpc().client.user.setRoles({ userId, roleIds: [role.id], version: 2 });
  expect(await readRow(email)).toMatchObject({ roles: [{ id: role.id }], version: 3 });
});

it("rejects an assignment opened before the user's roles changed through a role", async () => {
  const member = await createAccount();
  const role = await seedRole();
  const addMember = () => rpc().client.role.addMembers({ roleId: role.id, userIds: [member.id] });
  // Each change starts from the membership the previous one left.
  const changes = [
    addMember,
    () => rpc().client.role.removeMember({ roleId: role.id, userId: member.id }),
    async () => {
      await rpc().client.role.delete({ roleId: role.id });
      await rpc().client.role.restore({ roleId: role.id });
    },
  ];
  expect(changes).toHaveLength(3);
  for (const change of changes) {
    if (change === changes[2]) {
      await addMember();
    }
    const opened = await readRow(member.email);
    await change();
    // The stale form still selects the role, which is active again after its restoration.
    await expect(
      rpc().client.user.setRoles({
        userId: member.id,
        roleIds: [role.id],
        version: opened?.version ?? -1,
      }),
    ).rejects.toMatchObject({ code: "EDIT_CONFLICT" });
  }
  expect(await readRoleIds(member.id)).toStrictEqual([]);
});

it("answers a current-version assignment that selects a deleted role with its state conflict", async () => {
  const member = await createAccount();
  const role = await seedRole();
  await rpc().client.role.delete({ roleId: role.id });
  await expect(
    rpc().client.user.setRoles({ userId: member.id, roleIds: [role.id], version: 0 }),
  ).rejects.toMatchObject({ code: "ROLE_STATE_CONFLICT" });
});

it("answers a stale save of a deleted user with its state conflict", async () => {
  const member = await createAccount();
  await rpc().client.user.delete({ userId: member.id });
  await expect(
    rpc().client.user.update({ userId: member.id, name: "Stale name", version: 0 }),
  ).rejects.toMatchObject({ code: "USER_STATE_CONFLICT" });
});

it("rejects an administrator's rename after the user renamed themself", async () => {
  const member = await createAccount();
  await createRpcClient(runtime.request, { cookie: member.cookie }).account.updateProfile({
    name: "Own name",
  });
  await expect(
    rpc().client.user.update({ userId: member.id, name: "Admin name", version: 0 }),
  ).rejects.toMatchObject({ code: "EDIT_CONFLICT" });
  expect((await readRow(member.email))?.name).toBe("Own name");
});

it("keeps the version through sign-in, two-factor, session and password changes", async () => {
  const member = await createAccount();
  const enabled = await auth(
    "/two-factor/enable",
    { password: member.password, method: "totp" },
    member.cookie,
  );
  expect(enabled.status).toBe(200);
  const { totpURI }: { totpURI: string } = await enabled.json();
  expect(
    (await auth("/two-factor/verify-totp", { code: createTotpCode(totpURI) }, member.cookie))
      .status,
  ).toBe(200);
  expect(await readRow(member.email)).toMatchObject({ twoFactorEnabled: true, version: 0 });
  await rpc().client.user.revokeSessions({ userId: member.id });
  const reset = crypto.randomUUID();
  await rpc().client.user.resetPassword({ userId: member.id, newPassword: reset });
  const signedIn = await auth("/sign-in/email", { email: member.email, password: reset });
  expect(signedIn.status).toBe(200);
  await createRpcClient(runtime.request, {
    cookie: getSessionCookie(signedIn),
  }).account.completePasswordSetup({ newPassword: crypto.randomUUID() });
  expect(await readRow(member.email)).toMatchObject({
    status: "active",
    twoFactorEnabled: false,
    lastSignInAt: expect.any(String),
    version: 0,
  });
  await expect(
    rpc().client.user.update({ userId: member.id, name: "Admin name", version: 0 }),
  ).resolves.toStrictEqual({ userId: member.id });
});

it("replays a keyed save that already succeeded instead of reporting a conflict", async () => {
  const member = await createAccount();
  const role = await seedRole();
  const headers = { "idempotency-key": crypto.randomUUID() };
  const input = { userId: member.id, roleIds: [role.id], version: 0 };
  const first = await rpc(headers).client.user.setRoles(input);
  const retry = rpc(headers);
  await expect(retry.client.user.setRoles(input)).resolves.toStrictEqual(first);
  expect(
    await runtime.db.query.auditLogs.findMany({ where: { requestId: retry.requestId } }),
  ).toStrictEqual([]);
  expect((await readRow(member.email))?.version).toBe(1);
  expect(await readRoleIds(member.id)).toStrictEqual([role.id]);
});
