import { getRouteApi } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { RowActionsMenu } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import { getRoleMenuItems } from "#/routes/_app/roles/-utils/role-menu-items.util.ts";
import type { RoleOperation } from "#/routes/_app/roles/-utils/role-menu-items.util.ts";
import type { Role } from "@tenon/contracts";
type RoleRowActionsProps = { role: Role; onAction: (operation: RoleOperation, role: Role) => void };
// The actual account flag, grants and target state determine each visible entry.
export function RoleRowActions({ role, onAction }: RoleRowActionsProps) {
  const { me, ability } = getRouteApi("/_app").useRouteContext();
  const { t, i18n } = useTranslation(["role", "common"]);
  return (
    <RowActionsMenu
      rowId={role.id}
      label={i18n.language === "zh-CN" ? (role.nameZh ?? role.nameEn) : role.nameEn}
      items={getRoleMenuItems(role, me.isSuperAdmin, ability, {
        label: (operation) => t(`actions.${operation}`),
        onSelect: (operation) => onAction(operation, role),
      })}
    />
  );
}
