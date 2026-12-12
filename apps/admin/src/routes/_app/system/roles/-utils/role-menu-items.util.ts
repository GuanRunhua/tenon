import {
  RiEditLine,
  RiGroupLine,
  RiDeleteBinLine,
  RiArrowGoBackLine,
  RiFileHistoryLine,
} from "@remixicon/react";

import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import type { RowActionsMenuItem } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import type { Role } from "@tenon/contracts";
import { isAuthorized } from "@tenon/contracts/permissions";
import type { AuthorizationContext, defineAbilityFor } from "@tenon/contracts/permissions";
import { AUDIT_LOG_POLICIES, ROLE_POLICIES, USER_POLICIES } from "@tenon/contracts/policies";
import type { AccessPolicy } from "@tenon/contracts/policies";
export type RoleOperation = "update" | "members" | "delete" | "restore" | "auditHistory";
// Member management reads the role's users through the user list; the operation log is a read-only
// drawer of the role's records.
const ROLE_OPERATION_POLICIES = {
  update: ROLE_POLICIES.update,
  members: USER_POLICIES.list,
  delete: ROLE_POLICIES.delete,
  restore: ROLE_POLICIES.restore,
  auditHistory: AUDIT_LOG_POLICIES.list,
} as const satisfies Record<RoleOperation, AccessPolicy>;
const ICONS = {
  update: RiEditLine,
  members: RiGroupLine,
  delete: RiDeleteBinLine,
  restore: RiArrowGoBackLine,
  auditHistory: RiFileHistoryLine,
};
const GROUPS = {
  update: "edit",
  members: "edit",
  delete: "remove",
  restore: "edit",
  auditHistory: "history",
};
// Full catalog grants still cannot replace the explicit super-administrator flag.
export function getRoleMenuItems(
  role: Pick<Role, "status">,
  isSuperAdmin: boolean,
  ability: ReturnType<typeof defineAbilityFor>,
  actions: {
    label: (operation: RoleOperation) => string;
    onSelect: (operation: RoleOperation) => void;
  },
) {
  // Deleted roles keep their history, so the separated operation log closes both menus.
  const operations: readonly RoleOperation[] =
    role.status === "deleted"
      ? ["restore", "auditHistory"]
      : ["update", "members", "delete", "auditHistory"];
  return operations
    .filter(
      (operation) =>
        (isDemoMode() &&
          (operation === "update" || operation === "delete" || operation === "restore")) ||
        isAuthorized({ ability, isSuperAdmin }, ROLE_OPERATION_POLICIES[operation].authorization),
    )
    .map((operation): RowActionsMenuItem => ({
      key: operation,
      label: actions.label(operation),
      icon: ICONS[operation],
      group: GROUPS[operation],
      tone: operation === "delete" ? "destructive" : undefined,
      onSelect: () => actions.onSelect(operation),
    }));
}

// The actions column follows the menu's policies; each row's state still filters its own menu.
export function hasAnyRoleOperation(actor: AuthorizationContext) {
  return (
    isDemoMode() ||
    Object.values(ROLE_OPERATION_POLICIES).some((policy) =>
      isAuthorized(actor, policy.authorization),
    )
  );
}
