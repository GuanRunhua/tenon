import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { roles, rolePermissions, userRoles } from "#/infra/db/schema/role.table.ts";
import {
  createTestRuntime,
  createRpcClient,
  createAuthRequest,
  getSessionCookie,
} from "#test/runtime.ts";
import { PERMISSION, PERMISSIONS } from "@tenon/contracts/permissions";

import { loadActorPermissions } from "./permission.util.ts";
let runtime: ReturnType<typeof createTestRuntime>;
beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});
it("grants a catalog union only from live memberships and refreshes it with one cookie", async () => {
  expect(await loadActorPermissions(runtime.db, null)).toStrictEqual([]);
  expect(
    await loadActorPermissions(runtime.db, { id: crypto.randomUUID(), isSuperAdmin: true }),
  ).toStrictEqual(PERMISSIONS);
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email: `${crypto.randomUUID()}@example.test`, name: "Roles actor", password },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "192.0.2.213" },
    ),
  );
  expect(response.status).toBe(200);
  const client = createRpcClient(runtime.request, { cookie: getSessionCookie(response) });
  expect((await client.account.me()).permissions).toStrictEqual([]);
  const created = await runtime.db
    .insert(roles)
    .values(
      Array.from({ length: 3 }, () => {
        const key = crypto.randomUUID();
        return { key, name: { en: key } };
      }),
    )
    .returning();
  const [first, second, deleted] = created;
  if (!first || !second || !deleted) {
    throw new Error("Missing role fixture");
  }
  await runtime.db.insert(rolePermissions).values([
    { roleId: first.id, permission: PERMISSION.USER.READ },
    { roleId: second.id, permission: PERMISSION.USER.READ },
    { roleId: second.id, permission: PERMISSION.ROLE.READ },
    { roleId: second.id, permission: "retired.read" },
    { roleId: deleted.id, permission: PERMISSION.USER.CREATE },
  ]);
  await runtime.db
    .insert(userRoles)
    .values(created.map((role) => ({ userId: user.id, roleId: role.id })));
  await runtime.db.update(roles).set({ deletedAt: new Date() }).where(eq(roles.id, deleted.id));
  expect((await client.account.me()).permissions).toStrictEqual(["user.read", "role.read"]);
  await runtime.db.delete(rolePermissions).where(eq(rolePermissions.roleId, second.id));
  expect((await client.account.me()).permissions).toStrictEqual(["user.read"]);
  await runtime.db.delete(userRoles).where(eq(userRoles.userId, user.id));
  expect((await client.account.me()).permissions).toStrictEqual([]);
  await runtime.db.update(users).set({ isSuperAdmin: true }).where(eq(users.id, user.id));
  const account = await client.account.me();
  expect(account.isSuperAdmin).toBe(true);
  expect(account.permissions).toStrictEqual(PERMISSIONS);
});
