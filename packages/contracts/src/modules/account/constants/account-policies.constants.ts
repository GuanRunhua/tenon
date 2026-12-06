import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const ACCOUNT_POLICIES = {
  me: { allowPendingPasswordSetup: true, authorization: AUTHORIZATION.NONE },
  updateLocale: { authorization: AUTHORIZATION.NONE },
  updatePreferences: { authorization: AUTHORIZATION.NONE },
  completePasswordSetup: { allowPendingPasswordSetup: true, authorization: AUTHORIZATION.NONE },
  getSignInOptions: { public: true },
  getTwoFactorStatus: { authorization: AUTHORIZATION.NONE },
  updateProfile: { authorization: AUTHORIZATION.NONE },
  listSecurityActivity: { authorization: AUTHORIZATION.NONE },
  listSessions: { authorization: AUTHORIZATION.NONE },
  revokeSession: { authorization: AUTHORIZATION.NONE },
  revokeOtherSessions: { authorization: AUTHORIZATION.NONE },
  listPasskeys: { authorization: AUTHORIZATION.NONE },
  renamePasskey: { authorization: AUTHORIZATION.NONE },
  removePasskey: { authorization: AUTHORIZATION.NONE },
} as const satisfies Record<string, AccessPolicy>;
