import type { MouseEvent } from "react";

// A click on one of these belongs to the control rather than opening its record.
const ROW_CONTROLS =
  "a, button, input, select, textarea, label, [role=button], [role=checkbox], [role=switch], [role=menuitem]";

// A table row or card opens its record from a click on itself, focusing its chevron first so the
// opened record returns focus there.
export function openRowOnClick(event: MouseEvent<HTMLElement>, onOpen: () => void) {
  const row = event.currentTarget;
  const { target } = event;
  const selection = getSelection();
  // Portalled popups bubble through React; controls and finished text selections keep their own
  // click.
  if (
    !(target instanceof Element) ||
    !row.contains(target) ||
    target.closest(ROW_CONTROLS) ||
    (selection && !selection.isCollapsed && selection.containsNode(row, true))
  ) {
    return;
  }
  row.querySelector<HTMLElement>("[data-row-open]")?.focus({ preventScroll: true });
  onOpen();
}
