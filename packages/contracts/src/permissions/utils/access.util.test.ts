import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { base } from "#/errors/common-errors.base.ts";
import { defineAbilityFor } from "#/permissions/ability.factory.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";

import { access, getAccess } from "./access.util.ts";

it("declares role reading separately from super-administrator writes", () => {
  expect(PERMISSIONS).toContain("role.read");
  expect(getAccess(base.meta(access("super-admin")).input(z.void()).output(z.void()))).toBe(
    "super-admin",
  );
  expect(defineAbilityFor(["role.read"]).can("read", "role")).toBe(true);
  expect(defineAbilityFor([]).can("read", "role")).toBe(false);
});
