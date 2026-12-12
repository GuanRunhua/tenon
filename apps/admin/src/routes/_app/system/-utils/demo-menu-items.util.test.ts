import { afterEach, expect, it, vi } from "vite-plus/test";

import { getRoleMenuItems } from "#/routes/_app/system/roles/-utils/role-menu-items.util.ts";
import { getUserMenuItems } from "#/routes/_app/system/users/-utils/user-menu-items.util.ts";
import { defineAbilityFor, PERMISSION } from "@tenon/contracts/permissions";

afterEach(() => vi.unstubAllEnvs());

it("shows demo commands without changing which read actions and user targets are allowed", () => {
  vi.stubEnv("MODE", "demo");
  const actor = { id: "visitor", isSuperAdmin: false };
  const user = {
    id: "sample",
    isSuperAdmin: false,
    status: "password-setup-required",
    lastSignInAt: null,
  } as const;
  const ability = defineAbilityFor([PERMISSION.USER.READ, PERMISSION.ROLE.READ]);
  const actions = { label: (action: string) => action, onSelect: () => undefined };
  const getUserKeys = (target: Parameters<typeof getUserMenuItems>[0]) =>
    getUserMenuItems(target, actor, ability, actions).map((item) => item.key);
  expect(getUserKeys(user)).toStrictEqual([
    "update",
    "resetPassword",
    "setRoles",
    "sendWelcomeEmail",
    "revokeSessions",
    "disable",
    "delete",
  ]);
  expect(getUserKeys({ ...user, id: actor.id })).toStrictEqual([
    "update",
    "setRoles",
    "sendWelcomeEmail",
  ]);
  expect(getUserKeys({ ...user, isSuperAdmin: true })).toStrictEqual([]);
  expect(
    getRoleMenuItems({ status: "active" }, actor.isSuperAdmin, ability, actions).map(
      (item) => item.key,
    ),
  ).toStrictEqual(["update", "members", "delete"]);
  expect(
    getRoleMenuItems({ status: "deleted" }, actor.isSuperAdmin, ability, actions).map(
      (item) => item.key,
    ),
  ).toStrictEqual(["restore"]);
});
