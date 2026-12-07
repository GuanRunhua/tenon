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
  // Whoever may delete may undo their own deletion; the API checks it is theirs.
  undoDelete: { authorization: PERMISSION.USER.DELETE },
  restore: { authorization: PERMISSION.USER.DELETE },
  // Whoever resets learns the new password and can sign in as the target, so only super
  // administrators may; super-administrator targets stay protected.
  resetPassword: { authorization: AUTHORIZATION.SUPER_ADMIN },
  setRoles: { authorization: AUTHORIZATION.SUPER_ADMIN },
  sendWelcomeEmail: { authorization: PERMISSION.USER.CREATE },
  revokeSessions: { authorization: PERMISSION.USER.REVOKE_SESSIONS },
} as const satisfies Record<string, AccessPolicy>;
