import { RiLoader4Line, RiMoreLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import { Fragment, useContext, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "#/components/ui/dropdown-menu.tsx";
import {
  TableActionsContext,
  useTableRowState,
} from "#/routes/_app/-hooks/use-table-actions-context.ts";

export type RowActionsMenuItem = { key: string; group?: string } & (
  | {
      label: string;
      icon?: RemixiconComponentType;
      tone?: "destructive";
      disabled?: boolean;
      onSelect: () => void;
      render?: never;
    }
  | {
      render: () => ReactNode;
      label?: never;
      icon?: never;
      tone?: never;
      disabled?: never;
      onSelect?: never;
    }
);
type RowActionsMenuProps = { rowId: string; label: string; items: readonly RowActionsMenuItem[] };
// Modules declare operations; the shared menu retains trigger, grouping and keyboard primitives.
export function RowActionsMenu({ rowId, label, items }: RowActionsMenuProps) {
  const { t } = useTranslation(["common"]);
  const { isBusy } = useTableRowState(rowId);
  const actions = useContext(TableActionsContext);
  const trigger = useRef<HTMLButtonElement>(null);
  const [isNativeFocusReturn, setIsNativeFocusReturn] = useState(false);
  const groups = new Map<string | undefined, RowActionsMenuItem[]>();
  for (const item of items) {
    const group = groups.get(item.group) ?? [];
    group.push(item);
    groups.set(item.group, group);
  }
  if (!items.length) {
    return null;
  }
  return (
    <DropdownMenu
      onOpenChange={(open, details) => {
        // Outside focus and sibling menus retain the primitive's own navigation behavior.
        setIsNativeFocusReturn(
          !open &&
            (details.reason === "outside-press" ||
              details.reason === "focus-out" ||
              details.reason === "sibling-open" ||
              details.reason === "trigger-hover"),
        );
      }}
    >
      <DropdownMenuTrigger
        ref={trigger}
        data-row-action-id={rowId}
        disabled={isBusy}
        aria-busy={isBusy}
        aria-label={t("actions.forRow", { name: label })}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-8 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
          />
        }
      >
        {isBusy ? (
          <RiLoader4Line aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        ) : (
          <RiMoreLine aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        finalFocus={
          actions && !isNativeFocusReturn
            ? () => {
                // A new dialog owns focus while this menu finishes closing.
                if (
                  document.querySelector(
                    '[role="dialog"][data-open], [role="alertdialog"][data-open]',
                  )
                ) {
                  return false;
                }
                actions.returnFocus(rowId, trigger.current);
                // Base UI otherwise snapshots a detached trigger or focuses a table's first tabbable child.
                return false;
              }
            : undefined
        }
        className="min-w-46 motion-reduce:transition-none motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none"
      >
        {Array.from(groups, ([group, entries], index) => (
          <Fragment key={group === undefined ? "ungrouped" : `group:${group}`}>
            {index > 0 && <DropdownMenuSeparator />}
            {entries.map((item) => {
              if (item.render) {
                return <Fragment key={item.key}>{item.render()}</Fragment>;
              }
              const Icon = item.icon;
              return (
                <DropdownMenuItem
                  key={item.key}
                  disabled={item.disabled}
                  variant={item.tone === "destructive" ? "destructive" : "default"}
                  className="min-h-9 gap-2 px-2 pointer-coarse:min-h-11"
                  onClick={() => {
                    trigger.current?.focus();
                    item.onSelect();
                  }}
                >
                  {Icon && <Icon aria-hidden="true" />}
                  {item.label}
                </DropdownMenuItem>
              );
            })}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
