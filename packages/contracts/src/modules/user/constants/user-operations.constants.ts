import type { UserStatus } from "#/modules/user/schemas/user.schema.ts";

export const USER_OPERATIONS = [
  "update",
  "disable",
  "enable",
  "delete",
  "restore",
  "resetPassword",
  "setRoles",
  "sendSetupEmail",
] as const;

export type UserOperation = (typeof USER_OPERATIONS)[number];

export const ALLOWED_USER_OPERATIONS: Record<UserStatus, readonly UserOperation[]> = {
  active: ["update", "disable", "delete", "resetPassword", "setRoles"],
  "password-setup-required": [
    "update",
    "disable",
    "delete",
    "resetPassword",
    "setRoles",
    "sendSetupEmail",
  ],
  disabled: ["update", "enable", "delete", "resetPassword", "setRoles"],
  deleted: ["restore"],
};
