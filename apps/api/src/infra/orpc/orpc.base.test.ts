import { call } from "@orpc/server";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { createAuthRequest, createTestRuntime, getSessionCookie } from "#test/runtime.ts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { os } from "./orpc.base.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("resolves permissions from the fresh session and carries them into the procedure context", async () => {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@example.test`,
      password,
      name: "Permission actor",
      data: { isSuperAdmin: true },
    },
  });
  const signedIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "192.0.2.232" },
    ),
  );
  expect(signedIn.status).toBe(200);
  const procedure = os.account.me.handler(({ context }) => {
    if (!context.actor) {
      throw new Error("Expected the signed-in middleware to resolve an actor");
    }
    return {
      id: context.actor.id,
      email: context.actor.email,
      name: context.actor.name,
      isPasswordSetupRequired: context.actor.isPasswordSetupRequired,
      isSuperAdmin: context.actor.isSuperAdmin,
      locale: "en",
      preferences: preferencesSchema.parse({}),
      permissions: [...context.permissions],
      lastSignInAt: context.actor.lastSignInAt?.toISOString() ?? null,
    };
  });
  const context = {
    ...runtime,
    headers: new Headers({ cookie: getSessionCookie(signedIn) }),
    requestId: "permission-context",
    traceId: "0af7651916cd43dd8448eb211c80319c",
    log: createLogger({
      requestId: "permission-context",
      service: "api",
      runtime: "node",
      level: "error",
    }),
  };
  expect((await call(procedure, undefined, { context })).permissions).toStrictEqual(PERMISSIONS);
  await runtime.db.update(users).set({ isSuperAdmin: false }).where(eq(users.id, user.id));
  expect((await call(procedure, undefined, { context })).permissions).toStrictEqual([]);
});
