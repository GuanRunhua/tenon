import { RiEditLine, RiGroupLine, RiDeleteBinLine, RiArrowGoBackLine } from "@remixicon/react";

import type { RowActionsMenuItem } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import type { Role } from "@tenon/contracts";
import { isAuthorized } from "@tenon/contracts/permissions";
import type { AuthorizationContext, defineAbilityFor } from "@tenon/contracts/permissions";
import { ROLE_POLICIES, USER_POLICIES } from "@tenon/contracts/policies";
import type { AccessPolicy } from "@tenon/contracts/policies";
export type RoleOperation = "update" | "members" | "delete" | "restore";
// Member management reads the role's users through the user list.
const ROLE_OPERATION_POLICIES = {
  update: ROLE_POLICIES.update,
  members: USER_POLICIES.list,
  delete: ROLE_POLICIES.delete,
  restore: ROLE_POLICIES.restore,
} as const satisfies Record<RoleOperation, AccessPolicy>;
const ICONS = {
  update: RiEditLine,
  members: RiGroupLine,
  delete: RiDeleteBinLine,
  restore: RiArrowGoBackLine,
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
  const operations: readonly RoleOperation[] =
    role.status === "deleted" ? ["restore"] : ["update", "members", "delete"];
  return operations
    .filter((operation) =>
      isAuthorized({ ability, isSuperAdmin }, ROLE_OPERATION_POLICIES[operation].authorization),
    )
    .map((operation): RowActionsMenuItem => ({
      key: operation,
      label: actions.label(operation),
      icon: ICONS[operation],
      group: operation === "delete" ? "remove" : "edit",
      tone: operation === "delete" ? "destructive" : undefined,
      onSelect: () => actions.onSelect(operation),
    }));
}

// The actions column follows the menu's policies; each row's state still filters its own menu.
export function hasAnyRoleOperation(actor: AuthorizationContext) {
  return Object.values(ROLE_OPERATION_POLICIES).some((policy) =>
    isAuthorized(actor, policy.authorization),
  );
}
