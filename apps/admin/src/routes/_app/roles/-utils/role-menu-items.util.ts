import { RiEditLine, RiGroupLine, RiDeleteBinLine, RiArrowGoBackLine } from "@remixicon/react";

import type { RowActionsMenuItem } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import type { Role } from "@tenon/contracts";
import type { defineAbilityFor } from "@tenon/contracts/permissions";
export type RoleOperation = "update" | "members" | "delete" | "restore";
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
  const operations: RoleOperation[] = [];
  if (role.status === "deleted") {
    if (isSuperAdmin) {
      operations.push("restore");
    }
  } else {
    if (isSuperAdmin) {
      operations.push("update");
    }
    if (ability.can("read", "user")) {
      operations.push("members");
    }
    if (isSuperAdmin) {
      operations.push("delete");
    }
  }
  return operations.map((operation): RowActionsMenuItem => ({
    key: operation,
    label: actions.label(operation),
    icon: ICONS[operation],
    group: operation === "delete" ? "remove" : "edit",
    tone: operation === "delete" ? "destructive" : undefined,
    onSelect: () => actions.onSelect(operation),
  }));
}
