import {
  RiArrowDownLine,
  RiArrowUpLine,
  RiContractLeftLine,
  RiContractRightLine,
  RiEyeOffLine,
  RiUnpinLine,
} from "@remixicon/react";
import { useTranslation } from "react-i18next";

import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
} from "#/components/ui/context-menu.tsx";

type Direction = "ascending" | "descending";
type HeaderMenuProps = {
  // The menu's name, which says whose column it is.
  label: string;
  // Undefined opens at the pointer; the ⋮ button aligns the menu to its end, the keyboard to the
  // header's start.
  anchor: HTMLElement | undefined;
  align: "start" | "end";
  // The header control that opened the menu from the keyboard, which regains focus when it closes.
  opener: HTMLElement | undefined;
  // Undefined when the column does not sort; "none" checks neither direction.
  sortDirection: Direction | "none" | undefined;
  onSort: (direction: Direction) => void;
  // The saved side, or undefined when the menu offers no pin items.
  pinSide: "start" | "end" | false | undefined;
  isPinReleased: boolean;
  onPin: (side: "start" | "end" | false) => void;
  onHide: (() => void) | undefined;
};

// One column's sort, pin and hide choices; each group shows only when it applies.
export function HeaderMenu({
  label,
  anchor,
  align,
  opener,
  sortDirection,
  onSort,
  pinSide,
  isPinReleased,
  onPin,
  onHide,
}: HeaderMenuProps) {
  const { t } = useTranslation(["common"]);
  // Read while the opener is still in the header: hiding its column removes it.
  const section = opener?.closest("thead");
  // Returns a keyboard open's control, or the header's Tab stop when hiding removed it; pointer
  // opens keep Base UI's default.
  function restoreFocus() {
    if (!opener || opener.isConnected) {
      return opener ?? true;
    }
    // The header's Tab stop moves to another column in the commit that removed this one.
    queueMicrotask(() => {
      section?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    });
    return false;
  }
  return (
    <ContextMenuContent
      render={<div ref={focusMenuOnMount} tabIndex={-1} />}
      // Base UI names the menu by the header cell's whole text; the label names just the column.
      aria-labelledby={undefined}
      aria-label={label}
      anchor={anchor}
      side={anchor ? "bottom" : "right"}
      align={align}
      alignOffset={0}
      sideOffset={4}
      finalFocus={restoreFocus}
    >
      {sortDirection !== undefined && (
        <ContextMenuRadioGroup
          value={sortDirection}
          onValueChange={(value: Direction) => onSort(value)}
        >
          <ContextMenuRadioItem value="ascending" closeOnClick>
            <RiArrowUpLine aria-hidden="true" />
            {t("table.sort.ascending")}
          </ContextMenuRadioItem>
          <ContextMenuRadioItem value="descending" closeOnClick>
            <RiArrowDownLine aria-hidden="true" />
            {t("table.sort.descending")}
          </ContextMenuRadioItem>
        </ContextMenuRadioGroup>
      )}
      {pinSide !== undefined && (
        <>
          {sortDirection !== undefined && <ContextMenuSeparator />}
          {pinSide !== "start" && (
            <ContextMenuItem onClick={() => onPin("start")}>
              <RiContractLeftLine aria-hidden="true" />
              {t("table.columnMenu.pinStart")}
            </ContextMenuItem>
          )}
          {pinSide !== "end" && (
            <ContextMenuItem onClick={() => onPin("end")}>
              <RiContractRightLine aria-hidden="true" />
              {t("table.columnMenu.pinEnd")}
            </ContextMenuItem>
          )}
          {pinSide && (
            <ContextMenuItem onClick={() => onPin(false)}>
              <RiUnpinLine aria-hidden="true" />
              {t("table.columnMenu.unpin")}
            </ContextMenuItem>
          )}
          {isPinReleased && (
            // The note wraps at the items' width instead of widening the menu.
            <p className="w-0 min-w-full px-1.5 py-1 text-xs text-muted-foreground">
              {t("table.columns.capNote")}
            </p>
          )}
        </>
      )}
      {onHide && (
        <>
          {(sortDirection !== undefined || pinSide !== undefined) && <ContextMenuSeparator />}
          <ContextMenuItem onClick={onHide}>
            <RiEyeOffLine aria-hidden="true" />
            {t("table.columnMenu.hide")}
          </ContextMenuItem>
        </>
      )}
    </ContextMenuContent>
  );
}

// Base UI defers initial focus to a frame; move into the modal before it hides the focused header.
function focusMenuOnMount(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
}
