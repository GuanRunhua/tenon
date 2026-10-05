import { getAllowedUserOperations } from "@tenon/contracts";
import type { User, UserOperation } from "@tenon/contracts";
import type { defineAbilityFor, Permission } from "@tenon/contracts/permissions";

const OPERATION_PERMISSIONS = {
  update: "user.update",
  resetPassword: "user.resetPassword",
  disable: "user.disable",
  enable: "user.disable",
  delete: "user.delete",
  restore: "user.delete",
} as const satisfies Record<UserOperation, Permission>;
const MENU_ORDER: UserOperation[] = [
  "update",
  "resetPassword",
  "disable",
  "enable",
  "delete",
  "restore",
];

// The shared target rules limit operations; procedure grants further limit their visibility.
export function getUserMenuItems(
  target: Pick<User, "id" | "status" | "isSuperAdmin">,
  actorId: string,
  ability: ReturnType<typeof defineAbilityFor>,
) {
  const allowed = getAllowedUserOperations(target, actorId);
  return MENU_ORDER.filter((operation) => {
    const permission = OPERATION_PERMISSIONS[operation];
    return allowed.includes(operation) && ability.can(permission.slice(5), "user");
  });
}
