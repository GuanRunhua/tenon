import { walkProcedureContractsAsync } from "@orpc/server";
import { expect, it } from "vite-plus/test";

import { getAccess, PERMISSIONS } from "@tenon/contracts/permissions";

import { orpcRouter } from "./orpc.router.ts";

it("declares a valid access level for every implemented procedure", async () => {
  expect(orpcRouter.user).toBeDefined();
  expect(Object.keys(orpcRouter.user).sort()).toStrictEqual([
    "create",
    "delete",
    "disable",
    "enable",
    "list",
    "resetPassword",
    "restore",
    "sendSetupEmail",
    "setRoles",
    "update",
  ]);
  const paths: string[] = [];
  await walkProcedureContractsAsync(orpcRouter, (procedure, path) => {
    paths.push(path.join("."));
    expect(["public", "signed-in", "authenticated", "super-admin", ...PERMISSIONS]).toContain(
      getAccess(procedure),
    );
  });
  expect(paths.sort()).toStrictEqual([
    "account.completePasswordSetup",
    "account.me",
    "account.signInOptions",
    "account.updateLocale",
    "account.updatePreferences",
    "role.addMembers",
    "role.create",
    "role.delete",
    "role.list",
    "role.removeMember",
    "role.restore",
    "role.update",
    "user.create",
    "user.delete",
    "user.disable",
    "user.enable",
    "user.list",
    "user.resetPassword",
    "user.restore",
    "user.sendSetupEmail",
    "user.setRoles",
    "user.update",
  ]);
});
