import { AUDIT_LOG_PERMISSION } from "./audit-log-permissions.constants.ts";
import { EMAIL_PERMISSION } from "./email-permissions.constants.ts";
import { ROLE_PERMISSION } from "./role-permissions.constants.ts";
import { USER_PERMISSION } from "./user-permissions.constants.ts";

export const PERMISSION = {
  USER: USER_PERMISSION,
  ROLE: ROLE_PERMISSION,
  AUDIT_LOG: AUDIT_LOG_PERMISSION,
  EMAIL: EMAIL_PERMISSION,
} as const;

export const PERMISSIONS = [
  ...Object.values(PERMISSION.USER),
  ...Object.values(PERMISSION.ROLE),
  ...Object.values(PERMISSION.AUDIT_LOG),
  ...Object.values(PERMISSION.EMAIL),
] as const;
export type Permission = (typeof PERMISSIONS)[number];
