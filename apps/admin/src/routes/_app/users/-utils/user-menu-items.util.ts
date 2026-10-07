import {
  RiEditLine,
  RiKey2Line,
  RiUserForbidLine,
  RiUserFollowLine,
  RiDeleteBinLine,
  RiArrowGoBackLine,
} from "@remixicon/react";

import type { RowActionsMenuItem } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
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
const ICONS = {
  update: RiEditLine,
  resetPassword: RiKey2Line,
  disable: RiUserForbidLine,
  enable: RiUserFollowLine,
  delete: RiDeleteBinLine,
  restore: RiArrowGoBackLine,
};
const GROUPS = {
  update: "edit",
  resetPassword: "edit",
  disable: "state",
  enable: "state",
  delete: "remove",
  restore: "remove",
};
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
  actions: {
    label: (operation: UserOperation) => string;
    onSelect: (operation: UserOperation) => void;
  },
) {
  const allowed = getAllowedUserOperations(target, actorId);
  return MENU_ORDER.filter((operation) => {
    const permission = OPERATION_PERMISSIONS[operation];
    return allowed.includes(operation) && ability.can(permission.slice(5), "user");
  }).map((operation): RowActionsMenuItem => ({
    key: operation,
    label: actions.label(operation),
    icon: ICONS[operation],
    group: GROUPS[operation],
    tone: operation === "disable" || operation === "delete" ? "destructive" : undefined,
    onSelect: () => actions.onSelect(operation),
  }));
}
