import { ALLOWED_USER_OPERATIONS } from "#/modules/user/constants/user-operations.constants.ts";
import type { UserStatus } from "#/modules/user/schemas/user.schema.ts";

// Server object rules and Admin menus use the same state matrix and self-protection rules.
export function getAllowedUserOperations(
  target: { id: string; status: UserStatus; isSuperAdmin: boolean },
  actorId: string,
) {
  if (target.isSuperAdmin) {
    return [];
  }
  return ALLOWED_USER_OPERATIONS[target.status].filter(
    (operation) =>
      target.id !== actorId ||
      (operation !== "disable" &&
        operation !== "delete" &&
        operation !== "resetPassword" &&
        operation !== "revokeSessions"),
  );
}
