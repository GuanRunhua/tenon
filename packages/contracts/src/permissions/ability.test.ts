import { expect, expectTypeOf, it } from "vitest";

import { defineAbilityFor } from "./ability.ts";
import { PERMISSIONS } from "./catalog.ts";
import type { Permission } from "./catalog.ts";

it("denies access when the permission catalog grants nothing", () => {
  expectTypeOf<Permission>().toEqualTypeOf<never>();
  expect(PERMISSIONS).toHaveLength(0);

  const ability = defineAbilityFor(PERMISSIONS);

  expect(ability.rules).toStrictEqual([]);
  expect(ability.can("read", "user")).toBe(false);
  expect(ability.can("manage", "all")).toBe(false);
});
