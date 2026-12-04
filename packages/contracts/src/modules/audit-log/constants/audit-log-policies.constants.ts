import { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const AUDIT_LOG_POLICIES = {
  list: { authorization: PERMISSION.AUDIT_LOG.READ },
  getTarget: { authorization: PERMISSION.AUDIT_LOG.READ },
} as const satisfies Record<string, AccessPolicy>;
