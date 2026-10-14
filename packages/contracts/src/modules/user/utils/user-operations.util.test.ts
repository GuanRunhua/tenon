import { expect, it } from "vite-plus/test";

import { USER_OPERATIONS } from "#/modules/user/constants/user-operations.constants.ts";
import { USER_STATUS, USER_STATUSES } from "#/modules/user/schemas/user.schema.ts";

import { getAllowedUserOperations } from "./user-operations.util.ts";

const ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000001";
const OTHER_ID = "019a17e4-3c4b-7000-8000-000000000002";

const OPERATION_CASES = [
  {
    status: USER_STATUS.ACTIVE,
    isSuperAdmin: false,
    isSelf: false,
    allowed: ["update", "disable", "delete", "resetPassword", "setRoles", "revokeSessions"],
  },
  {
    status: USER_STATUS.ACTIVE,
    isSuperAdmin: false,
    isSelf: true,
    allowed: ["update", "setRoles"],
  },
  { status: USER_STATUS.ACTIVE, isSuperAdmin: true, isSelf: false, allowed: [] },
  { status: USER_STATUS.ACTIVE, isSuperAdmin: true, isSelf: true, allowed: [] },
  {
    status: USER_STATUS.PASSWORD_SETUP_REQUIRED,
    isSuperAdmin: false,
    isSelf: false,
    allowed: [
      "update",
      "disable",
      "delete",
      "resetPassword",
      "setRoles",
      "sendSetupEmail",
      "revokeSessions",
    ],
  },
  {
    status: USER_STATUS.PASSWORD_SETUP_REQUIRED,
    isSuperAdmin: false,
    isSelf: true,
    allowed: ["update", "setRoles", "sendSetupEmail"],
  },
  { status: USER_STATUS.PASSWORD_SETUP_REQUIRED, isSuperAdmin: true, isSelf: false, allowed: [] },
  { status: USER_STATUS.PASSWORD_SETUP_REQUIRED, isSuperAdmin: true, isSelf: true, allowed: [] },
  {
    status: USER_STATUS.DISABLED,
    isSuperAdmin: false,
    isSelf: false,
    allowed: ["update", "enable", "delete", "resetPassword", "setRoles"],
  },
  {
    status: USER_STATUS.DISABLED,
    isSuperAdmin: false,
    isSelf: true,
    allowed: ["update", "enable", "setRoles"],
  },
  { status: USER_STATUS.DISABLED, isSuperAdmin: true, isSelf: false, allowed: [] },
  { status: USER_STATUS.DISABLED, isSuperAdmin: true, isSelf: true, allowed: [] },
  { status: USER_STATUS.DELETED, isSuperAdmin: false, isSelf: false, allowed: ["restore"] },
  { status: USER_STATUS.DELETED, isSuperAdmin: false, isSelf: true, allowed: ["restore"] },
  { status: USER_STATUS.DELETED, isSuperAdmin: true, isSelf: false, allowed: [] },
  { status: USER_STATUS.DELETED, isSuperAdmin: true, isSelf: true, allowed: [] },
] as const;

it("covers all sixteen account-state, super-administrator and self combinations", () => {
  expect(OPERATION_CASES).toHaveLength(16);
  expect(
    new Set(
      OPERATION_CASES.map(
        ({ status, isSuperAdmin, isSelf }) => `${status}/${isSuperAdmin}/${isSelf}`,
      ),
    ).size,
  ).toBe(16);
});

it.each(OPERATION_CASES)(
  "allows $allowed for $status with super-admin=$isSuperAdmin and self=$isSelf",
  ({ status, isSuperAdmin, isSelf, allowed }) => {
    expect(getAllowedUserOperations).toBeTypeOf("function");
    expect(
      getAllowedUserOperations(
        { id: isSelf ? ACTOR_ID : OTHER_ID, status, isSuperAdmin },
        ACTOR_ID,
      ),
    ).toStrictEqual(allowed);
  },
);

it("exports one status set and only the nine operations on an existing user", () => {
  expect(USER_STATUSES).toStrictEqual(["active", "password-setup-required", "disabled", "deleted"]);
  expect(USER_OPERATIONS).toStrictEqual([
    "update",
    "disable",
    "enable",
    "delete",
    "restore",
    "resetPassword",
    "setRoles",
    "sendSetupEmail",
    "revokeSessions",
  ]);
});
