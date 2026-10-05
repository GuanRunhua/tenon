import type { UserStatus } from "#/modules/user/schemas/user.schema.ts";

export const USER_OPERATIONS = [
  "update",
  "disable",
  "enable",
  "delete",
  "restore",
  "resetPassword",
] as const;

export type UserOperation = (typeof USER_OPERATIONS)[number];

export const ALLOWED_USER_OPERATIONS: Record<UserStatus, readonly UserOperation[]> = {
  active: ["update", "disable", "delete", "resetPassword"],
  "password-setup-required": ["update", "disable", "delete", "resetPassword"],
  disabled: ["update", "enable", "delete", "resetPassword"],
  deleted: ["restore"],
};
