import {
  RiMoreLine,
  RiEditLine,
  RiKey2Line,
  RiUserForbidLine,
  RiUserFollowLine,
  RiDeleteBinLine,
  RiArrowGoBackLine,
  RiLoader4Line,
} from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "#/components/ui/dropdown-menu.tsx";
import { getUserMenuItems } from "#/routes/_app/users/-utils/user-menu-items.util.ts";
import type { User, UserOperation } from "@tenon/contracts";
const ICONS = {
  update: RiEditLine,
  resetPassword: RiKey2Line,
  disable: RiUserForbidLine,
  enable: RiUserFollowLine,
  delete: RiDeleteBinLine,
  restore: RiArrowGoBackLine,
};
type UserActionsMenuProps = {
  user: User;
  isBusy: boolean;
  disabled: boolean;
  onAction: (operation: UserOperation, user: User) => void;
};
// Hidden operations never reach the menu; the API independently enforces grants and target rules.
export function UserActionsMenu({ user, isBusy, disabled, onAction }: UserActionsMenuProps) {
  const { me, ability } = getRouteApi("/_app").useRouteContext();
  const { t } = useTranslation(["user", "common"]);
  const operations = getUserMenuItems(user, me.id, ability);
  if (!operations.length) {
    return null;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={`user-actions-${user.id}`}
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-8 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
          />
        }
        aria-label={t("actions.forUser", { name: user.name })}
        aria-busy={isBusy}
      >
        {isBusy ? (
          <RiLoader4Line aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        ) : (
          <RiMoreLine aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-46 motion-reduce:transition-none motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none"
      >
        {operations.map((operation, index) => {
          const Icon = ICONS[operation];
          return (
            <Fragment key={operation}>
              {index > 0 &&
                (operation === "disable" || operation === "enable" || operation === "delete") && (
                  <DropdownMenuSeparator />
                )}
              <DropdownMenuItem
                className="min-h-9 gap-2 px-2 pointer-coarse:min-h-11"
                variant={
                  operation === "disable" || operation === "delete" ? "destructive" : "default"
                }
                onClick={() => onAction(operation, user)}
              >
                <Icon aria-hidden="true" />
                {t(`actions.${operation}`)}
              </DropdownMenuItem>
            </Fragment>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
