import { expect, it } from "vite-plus/test";

import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { getAccess } from "#/permissions/utils/access.util.ts";

import { userSearchConfig } from "./factories/user-search.factory.ts";
import { userTargetSchema } from "./schemas/user-target.schema.ts";
import { userContract } from "./user.contract.ts";

const USER_PROCEDURES = [
  { operation: "list", permission: "user.read", errors: [] },
  {
    operation: "create",
    permission: "user.create",
    errors: ["EMAIL_TAKEN", "EMAIL_BELONGS_TO_DELETED_USER", "SETUP_EMAIL_UNAVAILABLE"],
  },
  {
    operation: "update",
    permission: "user.update",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "disable",
    permission: "user.disable",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "enable",
    permission: "user.disable",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "delete",
    permission: "user.delete",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "restore",
    permission: "user.delete",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "resetPassword",
    permission: "user.resetPassword",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT", "SETUP_EMAIL_UNAVAILABLE"],
  },
  {
    operation: "setRoles",
    permission: "super-admin",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT", "ROLE_STATE_CONFLICT"],
  },
  {
    operation: "sendSetupEmail",
    permission: "user.create",
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT", "SETUP_EMAIL_UNAVAILABLE"],
  },
] as const;

it("exposes exactly ten user procedures", () => {
  expect(USER_PROCEDURES).toHaveLength(10);
  expect(userContract).toBeDefined();
  expect(Object.keys(userContract)).toStrictEqual(
    USER_PROCEDURES.map(({ operation }) => operation),
  );
});

it.each(USER_PROCEDURES)(
  "declares access and only the selected errors for user.$operation",
  ({ operation, permission, errors }) => {
    expect(userContract).toBeDefined();
    const procedure = userContract[operation];
    expect(getAccess(procedure)).toBe(permission);
    expect(Object.keys(procedure["~orpc"].errorMap).sort()).toStrictEqual(
      [...Object.keys(base["~orpc"].errorMap), ...errors].sort(),
    );
    for (const declaration of Object.values(procedure["~orpc"].errorMap)) {
      expect(declaration.data).toBe(rpcErrorDataSchema);
    }
    const output = operation === "list" ? userSearchConfig.output : userTargetSchema;
    expect(procedure["~orpc"].outputSchemas).toStrictEqual([output]);
  },
);
