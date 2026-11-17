import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const EMAIL_POLICIES = {
  listMessages: { authorization: PERMISSION.EMAIL.READ },
  listTemplates: { authorization: PERMISSION.EMAIL.READ },
  getTemplate: { authorization: PERMISSION.EMAIL.READ },
  getTemplateContent: { authorization: PERMISSION.EMAIL.READ },
  sendTestEmail: { authorization: AUTHORIZATION.SUPER_ADMIN },
} as const satisfies Record<string, AccessPolicy>;
