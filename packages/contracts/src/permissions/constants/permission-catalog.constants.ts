import { ROLE_PERMISSION } from "./role-permissions.constants.ts";
import { USER_PERMISSION } from "./user-permissions.constants.ts";

export const PERMISSION = {
  USER: USER_PERMISSION,
  ROLE: ROLE_PERMISSION,
} as const;

export const PERMISSIONS = [
  ...Object.values(PERMISSION.USER),
  ...Object.values(PERMISSION.ROLE),
] as const;
export type Permission = (typeof PERMISSIONS)[number];
