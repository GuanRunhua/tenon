import { ImplementedProcedure, walkProcedureContractsAsync } from "@orpc/server";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vite-plus/test";

import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
import { idempotencyMiddleware } from "#/infra/orpc/middlewares/idempotency.middleware.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";
import { getAccess } from "@tenon/contracts";
import { accessPolicySchema } from "@tenon/contracts/policies";

import { orpcRouter } from "./orpc.router.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;
const PASSWORD = crypto.randomUUID();

beforeAll(async () => {
  runtime = createTestRuntime();
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Router composition administrator",
      email: `${crypto.randomUUID()}@example.test`,
      password: PASSWORD,
      data: { isSuperAdmin: true },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password: PASSWORD },
      { "x-real-ip": "198.19.82.2" },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the router administrator fixture to sign in");
  }
  cookie = getSessionCookie(response);
  return () => runtime.pool.end();
});

it("keeps every policy and appends one replay middleware after each leaf's schemas", async () => {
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
    "undoDelete",
    "update",
  ]);
  expect(Object.keys(orpcRouter.auditLog)).toStrictEqual(["list", "getTarget"]);
  expect(Object.keys(orpcRouter.email).sort()).toStrictEqual([
    "getTemplate",
    "getTemplatePreview",
    "listMessages",
    "listTemplates",
    "sendTestEmail",
  ]);
  const paths: string[] = [];
  const setupPaths: string[] = [];
  const publicPaths: string[] = [];
  const implemented: unknown[] = Object.values(orpcRouter).flatMap((module) =>
    Object.values(module),
  );
  expect(implemented).toHaveLength(41);
  for (const procedure of implemented) {
    if (!(procedure instanceof ImplementedProcedure)) {
      throw new Error("Expected an implemented procedure");
    }
    const ordered = procedure["~orpc"].orderedMiddlewares;
    expect(ordered).toHaveLength(4);
    expect(ordered.filter((entry) => entry.middleware === idempotencyMiddleware)).toStrictEqual([
      {
        middleware: idempotencyMiddleware,
        inputSchemasLengthAtUse: 1,
        outputSchemasLengthAtUse: 1,
      },
    ]);
    expect(ordered.at(-1)?.middleware).toBe(idempotencyMiddleware);
  }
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
  expect(publicPaths).toStrictEqual(["account.getSignInOptions"]);
  expect(paths.sort()).toStrictEqual([
    "account.completePasswordSetup",
    "account.getSignInOptions",
    "account.getTwoFactorStatus",
    "account.listPasskeys",
    "account.listSecurityActivity",
    "account.listSessions",
    "account.me",
    "account.removePasskey",
    "account.renamePasskey",
    "account.revokeOtherSessions",
    "account.revokeSession",
    "account.updateLocale",
    "account.updatePreferences",
    "account.updateProfile",
    "auditLog.getTarget",
    "auditLog.list",
    "email.getTemplate",
    "email.getTemplatePreview",
    "email.listMessages",
    "email.listTemplates",
    "email.sendTestEmail",
    "role.addMembers",
    "role.create",
    "role.delete",
    "role.list",
    "role.removeMember",
    "role.restore",
    "role.undoDelete",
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
    "user.undoDelete",
    "user.update",
  ]);
});

it("fingerprints decoded input and validates replayed ACKs with one access chain per request", async () => {
  const access = await import("#/infra/auth/utils/access.util.ts");
  const session = vi.spyOn(runtime.auth.api, "getSession");
  const accessCheck = vi.spyOn(access, "checkAccess");
  const key = crypto.randomUUID();
  const client = createRpcClient(runtime.request, { cookie, "idempotency-key": key });
  const email = `${crypto.randomUUID()}@example.test`;
  const input = { name: "Decoded input", email, password: PASSWORD };
  const created = await client.user.create({
    ...input,
    name: ` ${input.name} `,
    email: email.toUpperCase(),
  });
  await expect(client.user.create(input)).resolves.toStrictEqual(created);
  expect(session).toHaveBeenCalledTimes(2);
  expect(accessCheck).toHaveBeenCalledTimes(2);

  await runtime.db
    .update(idempotencyRecords)
    .set({ response: { userId: "invalid" } })
    .where(eq(idempotencyRecords.key, key));
  await expect(client.user.create(input)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  expect(session).toHaveBeenCalledTimes(3);
  expect(accessCheck).toHaveBeenCalledTimes(3);
});
