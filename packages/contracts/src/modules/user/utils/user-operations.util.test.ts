import { expect, expectTypeOf, it } from "vite-plus/test";

import { USER_OPERATIONS } from "#/modules/user/constants/user-operations.constants.ts";
import { USER_STATUS, USER_STATUSES } from "#/modules/user/schemas/user.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { getAllowedUserOperations, getUserOperationRejection } from "./user-operations.util.ts";

const ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000001";
const OTHER_ID = "019a17e4-3c4b-7000-8000-000000000002";

it("rejects a welcome email for a pending user who has signed in", () => {
  const target = {
    id: OTHER_ID,
    status: USER_STATUS.PASSWORD_SETUP_REQUIRED,
    isSuperAdmin: false,
    lastSignInAt: "2026-11-06T00:00:00.000Z",
  };
  expect(getUserOperationRejection(target, ACTOR_ID, "sendWelcomeEmail")).toBe(
    TENON_ERRORS.USER_STATE_CONFLICT,
  );
  expect(getAllowedUserOperations(target, ACTOR_ID)).not.toContain("sendWelcomeEmail");
});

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
      "sendWelcomeEmail",
      "revokeSessions",
    ],
  },
  {
    status: USER_STATUS.PASSWORD_SETUP_REQUIRED,
    isSuperAdmin: false,
    isSelf: true,
    allowed: ["update", "setRoles", "sendWelcomeEmail"],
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

const {
  USER_PROTECTED: PROTECTED,
  USER_STATE_CONFLICT: STATE_CONFLICT,
  SETUP_EMAIL_UNAVAILABLE: EMAIL_UNAVAILABLE,
} = TENON_ERRORS;
// Columns follow the separately asserted public operation order; expected reasons are not derived
// from the allow-list, so protection/state overlap and disabled welcome email stay independently observable.
const REJECTIONS_BY_STATUS = {
  [USER_STATUS.ACTIVE]: {
    other: [null, null, STATE_CONFLICT, null, STATE_CONFLICT, null, null, STATE_CONFLICT, null],
    self: [
      null,
      PROTECTED,
      STATE_CONFLICT,
      PROTECTED,
      STATE_CONFLICT,
      PROTECTED,
      null,
      STATE_CONFLICT,
      PROTECTED,
    ],
  },
  [USER_STATUS.PASSWORD_SETUP_REQUIRED]: {
    other: [null, null, STATE_CONFLICT, null, STATE_CONFLICT, null, null, null, null],
    self: [
      null,
      PROTECTED,
      STATE_CONFLICT,
      PROTECTED,
      STATE_CONFLICT,
      PROTECTED,
      null,
      null,
      PROTECTED,
    ],
  },
  [USER_STATUS.DISABLED]: {
    other: [
      null,
      STATE_CONFLICT,
      null,
      null,
      STATE_CONFLICT,
      null,
      null,
      EMAIL_UNAVAILABLE,
      STATE_CONFLICT,
    ],
    self: [
      null,
      PROTECTED,
      null,
      PROTECTED,
      STATE_CONFLICT,
      PROTECTED,
      null,
      EMAIL_UNAVAILABLE,
      PROTECTED,
    ],
  },
  [USER_STATUS.DELETED]: {
    other: [
      STATE_CONFLICT,
      STATE_CONFLICT,
      STATE_CONFLICT,
      STATE_CONFLICT,
      null,
      STATE_CONFLICT,
      STATE_CONFLICT,
      STATE_CONFLICT,
      STATE_CONFLICT,
    ],
    self: [
      STATE_CONFLICT,
      PROTECTED,
      STATE_CONFLICT,
      PROTECTED,
      null,
      PROTECTED,
      STATE_CONFLICT,
      STATE_CONFLICT,
      PROTECTED,
    ],
  },
} as const;
const PROTECTED_REJECTIONS = [
  PROTECTED,
  PROTECTED,
  PROTECTED,
  PROTECTED,
  PROTECTED,
  PROTECTED,
  PROTECTED,
  PROTECTED,
  PROTECTED,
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
        { id: isSelf ? ACTOR_ID : OTHER_ID, status, isSuperAdmin, lastSignInAt: null },
        ACTOR_ID,
      ),
    ).toStrictEqual(allowed);
  },
);

it.each(OPERATION_CASES)(
  "returns exact rejection definitions for $status with super-admin=$isSuperAdmin and self=$isSelf",
  ({ status, isSuperAdmin, isSelf }) => {
    const rejections = isSuperAdmin
      ? PROTECTED_REJECTIONS
      : REJECTIONS_BY_STATUS[status][isSelf ? "self" : "other"];
    expect(USER_OPERATIONS).toHaveLength(9);
    expect(rejections).toHaveLength(9);
    for (const [index, operation] of USER_OPERATIONS.entries()) {
      expect(
        getUserOperationRejection(
          { id: isSelf ? ACTOR_ID : OTHER_ID, status, isSuperAdmin, lastSignInAt: null },
          ACTOR_ID,
          operation,
        ),
      ).toBe(rejections[index]);
    }
  },
);

it("retains the concrete nullable rejection type and mutable allow-list type", () => {
  expectTypeOf<ReturnType<typeof getUserOperationRejection>>().toEqualTypeOf<
    | null
    | typeof TENON_ERRORS.USER_PROTECTED
    | typeof TENON_ERRORS.USER_STATE_CONFLICT
    | typeof TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE
  >();
  expectTypeOf<ReturnType<typeof getAllowedUserOperations>>().toEqualTypeOf<
    (typeof USER_OPERATIONS)[number][]
  >();
});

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
    "sendWelcomeEmail",
    "revokeSessions",
  ]);
});
