import {
  ALLOWED_USER_OPERATIONS,
  USER_OPERATIONS,
} from "#/modules/user/constants/user-operations.constants.ts";
import type { UserOperation } from "#/modules/user/constants/user-operations.constants.ts";
import { USER_STATUS } from "#/modules/user/constants/user-status.constants.ts";
import type { User } from "#/modules/user/schemas/user.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

// Target protection precedes state conflicts; welcome email for disabled targets keeps its dedicated rejection.
export function getUserOperationRejection(
  target: Pick<User, "id" | "status" | "isSuperAdmin" | "lastSignInAt">,
  actorId: string,
  operation: UserOperation,
):
  | null
  | typeof TENON_ERRORS.USER_PROTECTED
  | typeof TENON_ERRORS.USER_STATE_CONFLICT
  | typeof TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE {
  if (
    target.isSuperAdmin ||
    (target.id === actorId &&
      (operation === "disable" ||
        operation === "delete" ||
        operation === "resetPassword" ||
        operation === "revokeSessions"))
  ) {
    return TENON_ERRORS.USER_PROTECTED;
  }
  if (operation === "sendWelcomeEmail" && target.status === USER_STATUS.DISABLED) {
    return TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE;
  }
  if (
    !ALLOWED_USER_OPERATIONS[target.status].includes(operation) ||
    (operation === "sendWelcomeEmail" && target.lastSignInAt !== null)
  ) {
    return TENON_ERRORS.USER_STATE_CONFLICT;
  }
  return null;
}

// Keep the ordered, mutable allow-list facade for existing Admin and API consumers.
export function getAllowedUserOperations(
  target: Pick<User, "id" | "status" | "isSuperAdmin" | "lastSignInAt">,
  actorId: string,
): UserOperation[] {
  return USER_OPERATIONS.filter(
    (operation) => getUserOperationRejection(target, actorId, operation) === null,
  );
}
