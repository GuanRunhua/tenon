import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const ROLE_POLICIES = {
  list: { authorization: PERMISSION.ROLE.READ },
  create: { authorization: AUTHORIZATION.SUPER_ADMIN },
  update: { authorization: AUTHORIZATION.SUPER_ADMIN },
  delete: { authorization: AUTHORIZATION.SUPER_ADMIN },
  undoDelete: { authorization: AUTHORIZATION.SUPER_ADMIN },
  restore: { authorization: AUTHORIZATION.SUPER_ADMIN },
  addMembers: { authorization: AUTHORIZATION.SUPER_ADMIN },
  removeMember: { authorization: AUTHORIZATION.SUPER_ADMIN },
} as const satisfies Record<string, AccessPolicy>;
