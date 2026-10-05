import { expect, it } from "vite-plus/test";

import { PERMISSIONS } from "@tenon/contracts/permissions";

import { getActorPermissions } from "./permission.util.ts";

it("grants the complete catalog only to super administrators", () => {
  expect(getActorPermissions({ isSuperAdmin: true })).toStrictEqual(PERMISSIONS);
  expect(getActorPermissions({ isSuperAdmin: false })).toStrictEqual([]);
  expect(getActorPermissions(null)).toStrictEqual([]);
});
