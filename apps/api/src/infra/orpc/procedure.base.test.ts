import { call } from "@orpc/server";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import type { AccountState } from "#/infra/auth/utils/account-state.util.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { createAuthRequest, createTestRuntime, getSessionCookie } from "#test/runtime.ts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";
import { appearanceSchema } from "@tenon/contracts/schemas";

import { decideAccess, os } from "./procedure.base.ts";
import type { AccessDecision } from "./procedure.base.ts";

const STATES = [null, "deleted", "disabled", "password-setup-required", "active"] as const;
const DENIED_PERMISSION = [
  "UNAUTHORIZED",
  "UNAUTHORIZED",
  "ACCOUNT_DISABLED",
  "PASSWORD_SETUP_REQUIRED",
  "FORBIDDEN",
] as const;
const GRANTED_PERMISSION = [
  "UNAUTHORIZED",
  "UNAUTHORIZED",
  "ACCOUNT_DISABLED",
  "PASSWORD_SETUP_REQUIRED",
  "allow",
] as const;

// Columns follow STATES; undefined is a missing access declaration.
const TABLE: [unknown, readonly AccessDecision[]][] = [
  ["public", ["allow", "allow", "allow", "allow", "allow"]],
  ["signed-in", ["UNAUTHORIZED", "UNAUTHORIZED", "ACCOUNT_DISABLED", "allow", "allow"]],
  [
    "authenticated",
    ["UNAUTHORIZED", "UNAUTHORIZED", "ACCOUNT_DISABLED", "PASSWORD_SETUP_REQUIRED", "allow"],
  ],
  [undefined, DENIED_PERMISSION],
];

it("retains every account-state decision with both empty and full permission grants", () => {
  expect(TABLE).toHaveLength(4);
  expect(STATES).toHaveLength(5);
  const grantSets = [[], PERMISSIONS];
  expect(grantSets).toHaveLength(2);
  let count = 0;
  for (const permissions of grantSets) {
    for (const [access, decisions] of TABLE) {
      expect(decisions).toHaveLength(STATES.length);
      STATES.forEach((state: AccountState | null, index) => {
        expect({
          access,
          state,
          decision: decideAccess(access, state, { permissions, isSuperAdmin: false }),
        }).toStrictEqual({ access, state, decision: decisions[index] });
        count += 1;
      });
    }
  }
  expect(count).toBe(40);
});

it("checks all seven permission keys after account state, with matching, missing and different grants", () => {
  expect(PERMISSIONS).toHaveLength(7);
  let count = 0;
  for (const access of PERMISSIONS) {
    const cases: { permissions: readonly Permission[]; decisions: readonly AccessDecision[] }[] = [
      { permissions: [], decisions: DENIED_PERMISSION },
      { permissions: [access], decisions: GRANTED_PERMISSION },
      {
        permissions: [access === "user.read" ? "user.create" : "user.read"],
        decisions: DENIED_PERMISSION,
      },
    ];
    expect(cases).toHaveLength(3);
    for (const { permissions, decisions } of cases) {
      STATES.forEach((state, index) => {
        expect({
          access,
          state,
          permissions,
          decision: decideAccess(access, state, { permissions, isSuperAdmin: false }),
        }).toStrictEqual({ access, state, permissions, decision: decisions[index] });
        count += 1;
      });
    }
  }
  expect(count).toBe(105);
});

it("never grants an unknown or malformed access declaration", () => {
  const invalid = ["user.unknown", "manage.all", "", null, {}];
  expect(invalid).toHaveLength(5);
  for (const access of invalid) {
    expect(decideAccess(access, "active", { permissions: PERMISSIONS, isSuperAdmin: true })).toBe(
      "FORBIDDEN",
    );
  }
});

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
      appearance: appearanceSchema.parse({}),
      permissions: [...context.permissions],
    };
  });
  const context = {
    ...runtime,
    headers: new Headers({ cookie: getSessionCookie(signedIn) }),
    requestId: "permission-context",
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

it("checks super-admin access only after account-state precedence", () => {
  for (const isSuperAdmin of [false, true]) {
    expect(
      STATES.map((state) =>
        decideAccess("super-admin", state, { permissions: PERMISSIONS, isSuperAdmin }),
      ),
    ).toStrictEqual([
      "UNAUTHORIZED",
      "UNAUTHORIZED",
      "ACCOUNT_DISABLED",
      "PASSWORD_SETUP_REQUIRED",
      isSuperAdmin ? "allow" : "FORBIDDEN",
    ]);
  }
});
