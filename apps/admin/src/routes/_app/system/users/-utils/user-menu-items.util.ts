import {
  RiLogoutBoxRLine,
  RiEditLine,
  RiKey2Line,
  RiUserForbidLine,
  RiUserFollowLine,
  RiDeleteBinLine,
  RiArrowGoBackLine,
  RiShieldUserLine,
  RiMailSendLine,
  RiFileHistoryLine,
} from "@remixicon/react";

import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import type { RowActionsMenuItem } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import { getAllowedUserOperations } from "@tenon/contracts";
import type { User, UserOperation } from "@tenon/contracts";
import { isAuthorized } from "@tenon/contracts/permissions";
import type { AuthorizationContext, defineAbilityFor } from "@tenon/contracts/permissions";
import { AUDIT_LOG_POLICIES, USER_POLICIES } from "@tenon/contracts/policies";
import type { AccessPolicy } from "@tenon/contracts/policies";

const USER_OPERATION_POLICIES = {
  update: USER_POLICIES.update,
  resetPassword: USER_POLICIES.resetPassword,
  disable: USER_POLICIES.disable,
  enable: USER_POLICIES.enable,
  delete: USER_POLICIES.delete,
  restore: USER_POLICIES.restore,
  setRoles: USER_POLICIES.setRoles,
  sendWelcomeEmail: USER_POLICIES.sendWelcomeEmail,
  revokeSessions: USER_POLICIES.revokeSessions,
} as const satisfies Record<UserOperation, AccessPolicy>;
// Reading a user's records is not a user operation: no target rule limits it, so every
// row, including deleted and protected users, offers it to readers of the log.
const USER_MENU_POLICIES = {
  ...USER_OPERATION_POLICIES,
  auditHistory: AUDIT_LOG_POLICIES.list,
} as const satisfies Record<UserMenuOperation, AccessPolicy>;
const ICONS = {
  update: RiEditLine,
  resetPassword: RiKey2Line,
  disable: RiUserForbidLine,
  enable: RiUserFollowLine,
  delete: RiDeleteBinLine,
  restore: RiArrowGoBackLine,
  setRoles: RiShieldUserLine,
  sendWelcomeEmail: RiMailSendLine,
  auditHistory: RiFileHistoryLine,
  revokeSessions: RiLogoutBoxRLine,
};
const GROUPS = {
  update: "edit",
  resetPassword: "edit",
  disable: "state",
  enable: "state",
  delete: "remove",
  restore: "remove",
  setRoles: "edit",
  sendWelcomeEmail: "edit",
  auditHistory: "history",
  revokeSessions: "state",
};
const MENU_ORDER = [
  "update",
  "resetPassword",
  "setRoles",
  "sendWelcomeEmail",
  "revokeSessions",
  "disable",
  "enable",
  "delete",
  "restore",
  "auditHistory",
] as const;

export type UserMenuOperation = (typeof MENU_ORDER)[number];

// Contract operations follow the shared target rules; the Admin-only log entry has none.
function isAllowedForTarget(operation: UserMenuOperation, allowed: readonly UserOperation[]) {
  return operation === "auditHistory" || allowed.includes(operation);
}

// The shared target rules limit operations; procedure grants further limit their visibility.
export function getUserMenuItems(
  target: Pick<User, "id" | "status" | "isSuperAdmin" | "lastSignInAt">,
  actor: Pick<User, "id" | "isSuperAdmin">,
  ability: ReturnType<typeof defineAbilityFor>,
  actions: {
    label: (operation: UserMenuOperation) => string;
    onSelect: (operation: UserMenuOperation) => void;
  },
) {
  const allowed = getAllowedUserOperations(target, actor.id);
  return MENU_ORDER.filter((operation) => {
    const policy = USER_MENU_POLICIES[operation];
    return (
      isAllowedForTarget(operation, allowed) &&
      ((isDemoMode() && operation !== "auditHistory") ||
        isAuthorized({ ability, isSuperAdmin: actor.isSuperAdmin }, policy.authorization))
    );
  }).map((operation): RowActionsMenuItem => ({
    key: operation,
    label: actions.label(operation),
    icon: ICONS[operation],
    group: GROUPS[operation],
    tone:
      operation === "disable" || operation === "delete" || operation === "revokeSessions"
        ? "destructive"
        : undefined,
    onSelect: () => actions.onSelect(operation),
  }));
}

// The actions column follows the menu's policies; each row's state still filters its own menu.
export function hasAnyUserOperation(actor: AuthorizationContext) {
  return (
    isDemoMode() ||
    Object.values(USER_MENU_POLICIES).some((policy) => isAuthorized(actor, policy.authorization))
  );
}
