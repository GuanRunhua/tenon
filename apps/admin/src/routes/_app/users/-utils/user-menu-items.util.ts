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
import { isAuthorized } from "@tenon/contracts/permissions";
import type { AuthorizationContext, defineAbilityFor } from "@tenon/contracts/permissions";
import { USER_POLICIES } from "@tenon/contracts/policies";
import type { AccessPolicy } from "@tenon/contracts/policies";

const USER_OPERATION_POLICIES = {
  update: USER_POLICIES.update,
  resetPassword: USER_POLICIES.resetPassword,
  disable: USER_POLICIES.disable,
  enable: USER_POLICIES.enable,
  delete: USER_POLICIES.delete,
  restore: USER_POLICIES.restore,
  setRoles: USER_POLICIES.setRoles,
  sendSetupEmail: USER_POLICIES.sendSetupEmail,
} as const satisfies Record<UserOperation, AccessPolicy>;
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
    const policy = USER_OPERATION_POLICIES[operation];
    return (
      allowed.includes(operation) &&
      isAuthorized({ ability, isSuperAdmin: actor.isSuperAdmin }, policy.authorization)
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

// The actions column follows the menu's policies; each row's state still filters its own menu.
export function hasAnyUserOperation(actor: AuthorizationContext) {
  return Object.values(USER_OPERATION_POLICIES).some((policy) =>
    isAuthorized(actor, policy.authorization),
  );
}
