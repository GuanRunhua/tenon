import { RiLoader4Line, RiMoreLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import { Fragment, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "#/components/ui/dropdown-menu.tsx";

export type ActionsMenuItem = { key: string; group?: string } & (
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
type ActionsMenuProps = {
  // The trigger's accessible name.
  label: string;
  items: readonly ActionsMenuItem[];
  // The trigger's render element, such as a Button with its variant and size.
  trigger: ReactElement;
  // A busy owner disables the trigger and shows the spinner in place of its icon.
  isBusy?: boolean;
  // Returns focus after the menu closes by selection or Escape, in place of the primitive's
  // default return to the trigger.
  onReturnFocus?: (trigger: HTMLButtonElement | null) => void;
};

// The More menu of a row or a page header: items in groups divided by separators, coarse-pointer
// item height and reduced motion. A selection focuses the trigger first, so a dialog it opens
// returns focus there, and a newly opened dialog keeps final focus.
export function ActionsMenu({ label, items, trigger, isBusy, onReturnFocus }: ActionsMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isNativeFocusReturn, setIsNativeFocusReturn] = useState(false);
  const groups = new Map<string | undefined, ActionsMenuItem[]>();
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
        ref={triggerRef}
        disabled={isBusy}
        aria-busy={isBusy}
        aria-label={label}
        render={trigger}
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
          isNativeFocusReturn
            ? undefined
            : () => {
                // A new dialog owns focus while this menu finishes closing.
                if (
                  document.querySelector(
                    '[role="dialog"][data-open], [role="alertdialog"][data-open]',
                  )
                ) {
                  return false;
                }
                if (!onReturnFocus) {
                  return true;
                }
                onReturnFocus(triggerRef.current);
                return false;
              }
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
                    triggerRef.current?.focus();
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
