import {
  RiEditLine,
  RiKey2Line,
  RiUserForbidLine,
  RiUserFollowLine,
  RiDeleteBinLine,
  RiArrowGoBackLine,
  RiShieldUserLine,
  RiMailSendLine,
} from "@remixicon/react";

import type { RowActionsMenuItem } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import { getAllowedUserOperations } from "@tenon/contracts";
import type { User, UserOperation } from "@tenon/contracts";
import type { defineAbilityFor, Access } from "@tenon/contracts/permissions";

const OPERATION_ACCESS = {
  update: "user.update",
  resetPassword: "user.resetPassword",
  disable: "user.disable",
  enable: "user.disable",
  delete: "user.delete",
  restore: "user.delete",
  setRoles: "super-admin",
  sendSetupEmail: "user.create",
} as const satisfies Record<UserOperation, Access>;
const ICONS = {
  update: RiEditLine,
  resetPassword: RiKey2Line,
  disable: RiUserForbidLine,
  enable: RiUserFollowLine,
  delete: RiDeleteBinLine,
  restore: RiArrowGoBackLine,
  setRoles: RiShieldUserLine,
  sendSetupEmail: RiMailSendLine,
};
const GROUPS = {
  update: "edit",
  resetPassword: "edit",
  disable: "state",
  enable: "state",
  delete: "remove",
  restore: "remove",
  setRoles: "edit",
  sendSetupEmail: "edit",
};
const MENU_ORDER = [
  "update",
  "resetPassword",
  "setRoles",
  "sendSetupEmail",
  "disable",
  "enable",
  "delete",
  "restore",
] as const;

type UserMenuOperation = (typeof MENU_ORDER)[number];

// The shared target rules limit operations; procedure grants further limit their visibility.
export function getUserMenuItems(
  target: Pick<User, "id" | "status" | "isSuperAdmin">,
  actor: Pick<User, "id" | "isSuperAdmin">,
  ability: ReturnType<typeof defineAbilityFor>,
  actions: {
    label: (operation: UserMenuOperation) => string;
    onSelect: (operation: UserMenuOperation) => void;
  },
) {
  const allowed = getAllowedUserOperations(target, actor.id);
  return MENU_ORDER.filter((operation) => {
    const permission = OPERATION_ACCESS[operation];
    return (
      allowed.includes(operation) &&
      (permission === "super-admin" ? actor.isSuperAdmin : ability.can(permission.slice(5), "user"))
    );
  }).map((operation): RowActionsMenuItem => ({
    key: operation,
    label: actions.label(operation),
    icon: ICONS[operation],
    group: GROUPS[operation],
    tone: operation === "disable" || operation === "delete" ? "destructive" : undefined,
    onSelect: () => actions.onSelect(operation),
  }));
}
