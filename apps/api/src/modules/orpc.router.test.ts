import { walkProcedureContractsAsync } from "@orpc/server";
import { expect, it } from "vite-plus/test";

import { getAccess } from "@tenon/contracts";
import { accessPolicySchema } from "@tenon/contracts/policies";

import { orpcRouter } from "./orpc.router.ts";

it("declares a valid policy for every implemented procedure and only two setup exceptions", async () => {
  expect(orpcRouter.user).toBeDefined();
  expect(Object.keys(orpcRouter.user).sort()).toStrictEqual([
    "create",
    "delete",
    "disable",
    "enable",
    "list",
    "resetPassword",
    "restore",
    "revokeSessions",
    "sendWelcomeEmail",
    "setRoles",
    "update",
  ]);
  expect(Object.keys(orpcRouter.auditLog)).toStrictEqual(["list"]);
  const paths: string[] = [];
  const setupPaths: string[] = [];
  const publicPaths: string[] = [];
  await walkProcedureContractsAsync(orpcRouter, (procedure, path) => {
    const operation = path.join(".");
    paths.push(operation);
    const policy = accessPolicySchema.parse(getAccess(procedure));
    if (policy.public === true) {
      publicPaths.push(operation);
    } else if (policy.allowPendingPasswordSetup === true) {
      setupPaths.push(operation);
    }
  });
  expect(setupPaths.sort()).toStrictEqual(["account.completePasswordSetup", "account.me"]);
  expect(publicPaths).toStrictEqual(["account.signInOptions"]);
  expect(paths.sort()).toStrictEqual([
    "account.completePasswordSetup",
    "account.getTwoFactorStatus",
    "account.listPasskeys",
    "account.listSecurityActivity",
    "account.listSessions",
    "account.me",
    "account.removePasskey",
    "account.renamePasskey",
    "account.revokeOtherSessions",
    "account.revokeSession",
    "account.signInOptions",
    "account.updateLocale",
    "account.updatePreferences",
    "account.updateProfile",
    "auditLog.list",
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
    "user.revokeSessions",
    "user.sendWelcomeEmail",
    "user.setRoles",
    "user.update",
  ]);
});
