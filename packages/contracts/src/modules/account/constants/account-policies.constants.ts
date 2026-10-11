import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const ACCOUNT_POLICIES = {
  me: { allowPendingPasswordSetup: true, authorization: AUTHORIZATION.NONE },
  updateLocale: { authorization: AUTHORIZATION.NONE },
  updatePreferences: { authorization: AUTHORIZATION.NONE },
  completePasswordSetup: { allowPendingPasswordSetup: true, authorization: AUTHORIZATION.NONE },
  signInOptions: { public: true },
} as const satisfies Record<string, AccessPolicy>;
