import { getRouteApi } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { RowActionsMenu } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import { getRoleMenuItems } from "#/routes/_app/system/roles/-utils/role-menu-items.util.ts";
import type { RoleOperation } from "#/routes/_app/system/roles/-utils/role-menu-items.util.ts";
import type { Role } from "@tenon/contracts";

// A module-level route API is the same hook on every render, which React Compiler requires.
const APP_ROUTE = getRouteApi("/_app");
type RoleRowActionsProps = { role: Role; onAction: (operation: RoleOperation, role: Role) => void };
// The actual account flag, grants and target state determine each visible entry.
export function RoleRowActions({ role, onAction }: RoleRowActionsProps) {
  const me = APP_ROUTE.useRouteContext({ select: (context) => context.me });
  const ability = APP_ROUTE.useRouteContext({ select: (context) => context.ability });
  const localize = useLocalizedText();
  const { t } = useTranslation(["role", "common"]);
  return (
    <RowActionsMenu
      rowId={role.id}
      label={`${localize(role.name)} (${role.key})`}
      items={getRoleMenuItems(role, me.isSuperAdmin, ability, {
        label: (operation) => t(`actions.${operation}`),
        onSelect: (operation) => onAction(operation, role),
      })}
    />
  );
}
