import { expect, expectTypeOf, it } from "vite-plus/test";

import { defineAbilityFor } from "./ability.factory.ts";
import { PERMISSIONS } from "./constants/permission-catalog.constants.ts";
import type { Permission } from "./constants/permission-catalog.constants.ts";

it("denies access when the actor has no permission grants", () => {
  const ability = defineAbilityFor([]);

  expect(ability.rules).toStrictEqual([]);
  expect(ability.can("read", "user")).toBe(false);
  expect(ability.can("manage", "all")).toBe(false);
});

it("exposes exactly the seven catalog permissions", () => {
  expect(PERMISSIONS).toStrictEqual([
    "user.read",
    "user.create",
    "user.update",
    "user.disable",
    "user.delete",
    "user.resetPassword",
    "role.read",
  ]);
  expectTypeOf<Permission>().toEqualTypeOf<
    | "user.read"
    | "user.create"
    | "user.update"
    | "user.disable"
    | "user.delete"
    | "user.resetPassword"
    | "role.read"
  >();
  expectTypeOf<"user.unknown">().not.toExtend<Permission>();
});

it("grants only each named operation without a wildcard or another module", () => {
  const ability = defineAbilityFor(PERMISSIONS);
  const actions = ["read", "create", "update", "disable", "delete", "resetPassword"];
  expect(actions).toHaveLength(6);
  for (const action of actions) {
    expect(ability.can(action, "user")).toBe(true);
    expect(ability.can(action, "role")).toBe(action === "read");
  }
  expect(ability.can("unknown", "user")).toBe(false);
  expect(ability.can("manage", "all")).toBe(false);

  const readOnly = defineAbilityFor(["user.read"]);
  expect(readOnly.can("read", "user")).toBe(true);
  expect(readOnly.can("update", "user")).toBe(false);
});
