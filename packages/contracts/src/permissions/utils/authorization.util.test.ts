import { expect, expectTypeOf, it } from "vite-plus/test";

import { defineAbilityFor } from "#/permissions/ability.factory.ts";
import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSION, PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";
import type { Authorization } from "#/permissions/types/authorization.types.ts";

import { hasPermission, isAuthorized } from "./authorization.util.ts";

it("checks named permission keys through the shared CASL ability", () => {
  const reader = defineAbilityFor([PERMISSION.USER.READ]);
  expect(hasPermission(reader, PERMISSION.USER.READ)).toBe(true);
  expect(hasPermission(reader, PERMISSION.USER.CREATE)).toBe(false);
  expect(hasPermission(reader, PERMISSION.ROLE.READ)).toBe(false);
  expect(hasPermission(defineAbilityFor([]), PERMISSION.USER.READ)).toBe(false);
  expect(PERMISSIONS).toHaveLength(7);
  for (const permission of PERMISSIONS) {
    expect(hasPermission(defineAbilityFor([permission]), permission)).toBe(true);
  }
});

it("keeps no business authorization and the super-admin flag distinct from grants", () => {
  const ordinary = { ability: defineAbilityFor([]), isSuperAdmin: false };
  const fullGrants = { ability: defineAbilityFor(PERMISSIONS), isSuperAdmin: false };
  const superAdmin = { ability: defineAbilityFor(PERMISSIONS), isSuperAdmin: true };

  expect(isAuthorized(ordinary, AUTHORIZATION.NONE)).toBe(true);
  expect(isAuthorized(ordinary, PERMISSION.USER.CREATE)).toBe(false);
  expect(isAuthorized(fullGrants, PERMISSION.USER.CREATE)).toBe(true);
  expect(isAuthorized(fullGrants, AUTHORIZATION.SUPER_ADMIN)).toBe(false);
  expect(isAuthorized(superAdmin, AUTHORIZATION.SUPER_ADMIN)).toBe(true);
  expect(isAuthorized(superAdmin, PERMISSION.USER.CREATE)).toBe(true);
});

it("does not grant malformed requirements to a super-administrator", () => {
  const actor = { ability: defineAbilityFor(PERMISSIONS), isSuperAdmin: true };
  // @ts-expect-error Runtime validation must also deny values outside the declaration.
  expect(isAuthorized(actor, "unknown.read")).toBe(false);
  // @ts-expect-error Public access is a policy, not an authorization requirement.
  expect(isAuthorized(actor, "public")).toBe(false);
  // @ts-expect-error Missing requirements never become NONE.
  expect(isAuthorized(actor, undefined)).toBe(false);
  expectTypeOf<"public">().not.toExtend<Authorization>();
});
