import { defineAbilityFor, isAuthorized } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";
import { accessPolicySchema } from "@tenon/contracts/policies";
import { USER_STATUS } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import type { AccountState } from "./account-state.util.ts";

export const ACCESS_ALLOWED = "allow" as const;
export type AccessDecision = ReturnType<typeof checkAccess>;

// Only a validated policy can allow public/setup access; account failures precede authorization.
export function checkAccess(
  policy: unknown,
  actor: { state: AccountState | null; permissions: readonly Permission[]; isSuperAdmin: boolean },
) {
  const parsed = accessPolicySchema.safeParse(policy);
  if (parsed.success && parsed.data.public === true) {
    return ACCESS_ALLOWED;
  }
  const protectedPolicy = parsed.success && parsed.data.public !== true ? parsed.data : null;
  if (actor.state === null || actor.state === USER_STATUS.DELETED) {
    return TENON_ERRORS.UNAUTHORIZED.code;
  }
  if (actor.state === USER_STATUS.DISABLED) {
    return TENON_ERRORS.ACCOUNT_DISABLED.code;
  }
  if (
    actor.state === USER_STATUS.PASSWORD_SETUP_REQUIRED &&
    protectedPolicy?.allowPendingPasswordSetup !== true
  ) {
    return TENON_ERRORS.PASSWORD_SETUP_REQUIRED.code;
  }
  if (!protectedPolicy) {
    return TENON_ERRORS.FORBIDDEN.code;
  }
  return isAuthorized(
    { ability: defineAbilityFor(actor.permissions), isSuperAdmin: actor.isSuperAdmin },
    protectedPolicy.authorization,
  )
    ? ACCESS_ALLOWED
    : TENON_ERRORS.FORBIDDEN.code;
}
