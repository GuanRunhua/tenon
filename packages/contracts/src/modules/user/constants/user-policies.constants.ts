import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const USER_POLICIES = {
  list: { authorization: PERMISSION.USER.READ },
  create: { authorization: PERMISSION.USER.CREATE },
  update: { authorization: PERMISSION.USER.UPDATE },
  disable: { authorization: PERMISSION.USER.DISABLE },
  enable: { authorization: PERMISSION.USER.DISABLE },
  delete: { authorization: PERMISSION.USER.DELETE },
  restore: { authorization: PERMISSION.USER.DELETE },
  resetPassword: { authorization: PERMISSION.USER.RESET_PASSWORD },
  setRoles: { authorization: AUTHORIZATION.SUPER_ADMIN },
  sendWelcomeEmail: { authorization: PERMISSION.USER.CREATE },
  revokeSessions: { authorization: PERMISSION.USER.DISABLE },
} as const satisfies Record<string, AccessPolicy>;
