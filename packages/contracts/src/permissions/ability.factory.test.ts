import { expect, expectTypeOf, it } from "vite-plus/test";

import { defineAbilityFor } from "./ability.factory.ts";
import { PERMISSIONS } from "./constants/permission-catalog.constants.ts";
import type { Permission } from "./constants/permission-catalog.constants.ts";

it("denies access when the permission catalog grants nothing", () => {
  expectTypeOf<Permission>().toEqualTypeOf<never>();
  expect(PERMISSIONS).toHaveLength(0);

  const ability = defineAbilityFor(PERMISSIONS);

  expect(ability.rules).toStrictEqual([]);
  expect(ability.can("read", "user")).toBe(false);
  expect(ability.can("manage", "all")).toBe(false);
});
