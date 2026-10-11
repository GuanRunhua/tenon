import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { base } from "#/errors/common-errors.base.ts";
import { ROLE_POLICIES } from "#/modules/role/constants/role-policies.constants.ts";
import { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";

import { access, getAccess } from "./access.util.ts";

it("attaches the full module policy without replacing missing metadata with a default", () => {
  const procedure = base.meta(access(ROLE_POLICIES.create)).input(z.void()).output(z.void());
  expect(getAccess(procedure)).toStrictEqual(ROLE_POLICIES.create);
  expect(getAccess(base.input(z.void()).output(z.void()))).toBeUndefined();
  expect(getAccess(base.meta(access(ROLE_POLICIES.list)))).toStrictEqual({
    authorization: PERMISSION.ROLE.READ,
  });
});
