import { expect, it } from "vite-plus/test";

import { getAccess } from "#/common/utils/access.util.ts";
import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";

import { userSearchConfig } from "./factories/user-search.factory.ts";
import { deleteUserOutputSchema } from "./schemas/delete-user.schema.ts";
import { resetUserPasswordOutputSchema } from "./schemas/reset-user-password.schema.ts";
import { userTargetSchema } from "./schemas/user-target.schema.ts";
import { userContract } from "./user.contract.ts";

const USER_PROCEDURES = [
  { operation: "list", permission: PERMISSION.USER.READ, errors: [] },
  {
    operation: "create",
    permission: PERMISSION.USER.CREATE,
    errors: ["EMAIL_TAKEN", "EMAIL_BELONGS_TO_DELETED_USER"],
  },
  {
    operation: "update",
    permission: PERMISSION.USER.UPDATE,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT", "EDIT_CONFLICT"],
  },
  {
    operation: "disable",
    permission: PERMISSION.USER.DISABLE,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "enable",
    permission: PERMISSION.USER.DISABLE,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "delete",
    permission: PERMISSION.USER.DELETE,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "undoDelete",
    permission: PERMISSION.USER.DELETE,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT", "EDIT_CONFLICT", "ROLE_STATE_CONFLICT"],
  },
  {
    operation: "restore",
    permission: PERMISSION.USER.DELETE,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
  {
    operation: "resetPassword",
    permission: AUTHORIZATION.SUPER_ADMIN,
    errors: [
      "USER_PROTECTED",
      "USER_STATE_CONFLICT",
      "SETUP_EMAIL_UNAVAILABLE",
      "EMAIL_OUTCOME_UNCONFIRMED",
    ],
  },
  {
    operation: "setRoles",
    permission: AUTHORIZATION.SUPER_ADMIN,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT", "ROLE_STATE_CONFLICT", "EDIT_CONFLICT"],
  },
  {
    operation: "sendWelcomeEmail",
    permission: PERMISSION.USER.CREATE,
    errors: [
      "USER_PROTECTED",
      "USER_STATE_CONFLICT",
      "SETUP_EMAIL_UNAVAILABLE",
      "EMAIL_DELIVERY_FAILED",
      "EMAIL_OUTCOME_UNCONFIRMED",
    ],
  },
  {
    operation: "revokeSessions",
    permission: PERMISSION.USER.DISABLE,
    errors: ["USER_PROTECTED", "USER_STATE_CONFLICT"],
  },
] as const;

it("exposes exactly twelve user procedures", () => {
  expect(USER_PROCEDURES).toHaveLength(12);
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
    expect(getAccess(procedure)).toStrictEqual({ authorization: permission });
    expect(Object.keys(procedure["~orpc"].errorMap).sort()).toStrictEqual(
      [...Object.keys(base["~orpc"].errorMap), ...errors].sort(),
    );
    for (const declaration of Object.values(procedure["~orpc"].errorMap)) {
      expect(declaration.data).toBe(rpcErrorDataSchema);
    }
    const outputs: Partial<Record<typeof operation, unknown>> = {
      list: userSearchConfig.output,
      delete: deleteUserOutputSchema,
      resetPassword: resetUserPasswordOutputSchema,
    };
    expect(procedure["~orpc"].outputSchemas).toStrictEqual([
      outputs[operation] ?? userTargetSchema,
    ]);
  },
);

it("returns the deletion's version and takes it back for Undo", () => {
  const userId = "019a17e4-3c4b-7000-8000-000000000001";
  expect(deleteUserOutputSchema.parse({ userId, version: 3 })).toStrictEqual({
    userId,
    version: 3,
  });
  expect(deleteUserOutputSchema.safeParse({ userId }).success).toBe(false);
  expect(userContract.undoDelete["~orpc"].inputSchemas).toStrictEqual([deleteUserOutputSchema]);
});
