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
    "update",
  ]);
  const paths: string[] = [];
  await walkProcedureContractsAsync(orpcRouter, (procedure, path) => {
    paths.push(path.join("."));
    expect(["public", "signed-in", "authenticated", ...PERMISSIONS]).toContain(
      getAccess(procedure),
    );
  });
  expect(paths.sort()).toStrictEqual([
    "account.completePasswordSetup",
    "account.me",
    "account.signInOptions",
    "account.updateLocale",
    "account.updatePreferences",
    "user.create",
    "user.delete",
    "user.disable",
    "user.enable",
    "user.list",
    "user.resetPassword",
    "user.restore",
    "user.update",
  ]);
});
