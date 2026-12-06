import { expect, it } from "vite-plus/test";

import { currentAccountSchema } from "#/modules/account/schemas/account-me.schema.ts";
import { userSearchConfig } from "#/modules/user/factories/user-search.factory.ts";

import { setUserRolesInputSchema } from "./set-user-roles.schema.ts";
const userId = "019a17e4-3c4b-7000-8000-000000000001";
it("accepts a scalar UUID member scope and distinct replacement sets up to 100 roles", () => {
  expect(userSearchConfig.input.parse({ roleId: userId }).roleId).toBe(userId);
  expect(userSearchConfig.input.safeParse({ roleId: [userId] }).success).toBe(false);
  expect(setUserRolesInputSchema.parse({ userId, roleIds: [], version: 0 })).toStrictEqual({
    userId,
    roleIds: [],
    version: 0,
  });
  expect(
    setUserRolesInputSchema.safeParse({ userId, roleIds: [userId, userId], version: 0 }).success,
  ).toBe(false);
  expect(
    setUserRolesInputSchema.safeParse({
      userId,
      roleIds: [userId, userId.toUpperCase()],
      version: 0,
    }).success,
  ).toBe(false);
  expect(
    setUserRolesInputSchema.safeParse({ userId, roleIds: [userId.toUpperCase()], version: 0 })
      .success,
  ).toBe(true);
  expect(
    setUserRolesInputSchema.safeParse({ userId, roleIds: [], version: 0, extra: true }).success,
  ).toBe(false);
  const roleIds = Array.from(
    { length: 100 },
    (_, i) => `019a17e4-3c4b-7000-8000-${String(i).padStart(12, "0")}`,
  );
  expect(setUserRolesInputSchema.safeParse({ userId, roleIds, version: 0 }).success).toBe(true);
  expect(
    setUserRolesInputSchema.safeParse({
      userId,
      roleIds: [...roleIds, "019a17e4-3c4b-7000-8000-000000000100"],
      version: 0,
    }).success,
  ).toBe(false);
});
it("requires the account's explicit super-administrator flag", () => {
  expect(currentAccountSchema.shape.isSuperAdmin).toBeDefined();
});
