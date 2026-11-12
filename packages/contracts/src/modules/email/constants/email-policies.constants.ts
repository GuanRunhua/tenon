import { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const EMAIL_POLICIES = {
  listMessages: { authorization: PERMISSION.EMAIL.READ },
} as const satisfies Record<string, AccessPolicy>;
