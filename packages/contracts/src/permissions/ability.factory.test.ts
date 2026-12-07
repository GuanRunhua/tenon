import { expect, expectTypeOf, it } from "vite-plus/test";

import { defineAbilityFor } from "./ability.factory.ts";
import { PERMISSION, PERMISSIONS } from "./constants/permission-catalog.constants.ts";
import type { Permission } from "./constants/permission-catalog.constants.ts";

it("denies access when the actor has no permission grants", () => {
  const ability = defineAbilityFor([]);

  expect(ability.rules).toStrictEqual([]);
  expect(ability.can("read", "user")).toBe(false);
  expect(ability.can("manage", "all")).toBe(false);
});

it("exposes exactly the nine catalog permissions", () => {
  expect(PERMISSIONS).toStrictEqual([
    "user.read",
    "user.create",
    "user.update",
    "user.disable",
    "user.revokeSessions",
    "user.delete",
    "role.read",
    "auditLog.read",
    "email.read",
  ]);
  expect(new Set(PERMISSIONS).size).toBe(9);
  expect(Object.values(PERMISSION.USER)).toStrictEqual(PERMISSIONS.slice(0, 6));
  expect(Object.values(PERMISSION.ROLE)).toStrictEqual(PERMISSIONS.slice(6, 7));
  expect(Object.values(PERMISSION.AUDIT_LOG)).toStrictEqual(PERMISSIONS.slice(7, 8));
  expect(Object.values(PERMISSION.EMAIL)).toStrictEqual(PERMISSIONS.slice(8));
  expectTypeOf<Permission>().toEqualTypeOf<
    | "user.read"
    | "user.create"
    | "user.update"
    | "user.disable"
    | "user.revokeSessions"
    | "user.delete"
    | "role.read"
    | "auditLog.read"
    | "email.read"
  >();
  expectTypeOf<"user.unknown">().not.toExtend<Permission>();
});

it("grants only each named operation without a wildcard or another module", () => {
  const ability = defineAbilityFor(PERMISSIONS);
  const actions = ["read", "create", "update", "disable", "revokeSessions", "delete"];
  expect(actions).toHaveLength(6);
  for (const action of actions) {
    expect(ability.can(action, "user")).toBe(true);
    expect(ability.can(action, "role")).toBe(action === "read");
    expect(ability.can(action, "auditLog")).toBe(action === "read");
  }
  expect(ability.can("unknown", "user")).toBe(false);
  expect(ability.can("manage", "all")).toBe(false);

  const readOnly = defineAbilityFor([PERMISSION.USER.READ]);
  expect(readOnly.can("read", "user")).toBe(true);
  expect(readOnly.can("update", "user")).toBe(false);
});
