import { getRouteApi } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { RowActionsMenu } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import { getUserMenuItems } from "#/routes/_app/system/users/-utils/user-menu-items.util.ts";
import type { UserMenuOperation } from "#/routes/_app/system/users/-utils/user-menu-items.util.ts";
import type { User } from "@tenon/contracts";

// A module-level route API is the same hook on every render, which React Compiler requires.
const APP_ROUTE = getRouteApi("/_app");
type UserRowActionsProps = {
  user: User;
  onAction: (operation: UserMenuOperation, user: User) => void;
};
// Domain grants and row rules supply the shared menu's actual operations.
export function UserRowActions({ user, onAction }: UserRowActionsProps) {
  const me = APP_ROUTE.useRouteContext({ select: (context) => context.me });
  const ability = APP_ROUTE.useRouteContext({ select: (context) => context.ability });
  const { t } = useTranslation(["user", "common"]);
  return (
    <RowActionsMenu
      rowId={user.id}
      label={user.name}
      items={getUserMenuItems(user, me, ability, {
        label: (operation) => t(`actions.${operation}`),
        onSelect: (operation) => onAction(operation, user),
      })}
    />
  );
}
