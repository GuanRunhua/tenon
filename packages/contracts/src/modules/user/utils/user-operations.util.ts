import {
  ALLOWED_USER_OPERATIONS,
  USER_OPERATIONS,
} from "#/modules/user/constants/user-operations.constants.ts";
import type { UserOperation } from "#/modules/user/constants/user-operations.constants.ts";
import type { User } from "#/modules/user/schemas/user.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

// Target protection precedes state conflicts.
export function getUserOperationRejection(
  target: Pick<User, "id" | "status" | "isSuperAdmin" | "lastSignInAt">,
  actorId: string,
  operation: UserOperation,
): null | typeof TENON_ERRORS.USER_PROTECTED | typeof TENON_ERRORS.USER_STATE_CONFLICT {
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
