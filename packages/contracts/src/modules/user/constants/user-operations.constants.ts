import type { UserStatus } from "#/modules/user/schemas/user.schema.ts";

import { USER_STATUS } from "./user-status.constants.ts";

export const USER_OPERATIONS = [
  "update",
  "disable",
  "enable",
  "delete",
  "restore",
  "resetPassword",
  "setRoles",
  "sendWelcomeEmail",
  "revokeSessions",
] as const;

export type UserOperation = (typeof USER_OPERATIONS)[number];

export const ALLOWED_USER_OPERATIONS: Record<UserStatus, readonly UserOperation[]> = {
  [USER_STATUS.ACTIVE]: [
    "update",
    "disable",
    "delete",
    "resetPassword",
    "setRoles",
    "revokeSessions",
  ],
  [USER_STATUS.PASSWORD_SETUP_REQUIRED]: [
    "update",
    "disable",
    "delete",
    "resetPassword",
    "setRoles",
    "sendWelcomeEmail",
    "revokeSessions",
  ],
  [USER_STATUS.DISABLED]: ["update", "enable", "delete", "resetPassword", "setRoles"],
  [USER_STATUS.DELETED]: ["restore"],
};
