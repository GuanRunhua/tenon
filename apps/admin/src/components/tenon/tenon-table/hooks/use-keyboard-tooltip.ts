import type { TooltipRootChangeEventDetails } from "@base-ui/react/tooltip";
import { useState } from "react";

// Whether a tooltip last opened from keyboard focus. Only an open updates it, so the closing
// tooltip keeps the text it opened with.
export function useKeyboardTooltip() {
  const [byKeyboard, setByKeyboard] = useState(false);
  function onOpenChange(open: boolean, { reason }: TooltipRootChangeEventDetails) {
    if (open) {
      setByKeyboard(reason === "trigger-focus");
    }
  }
  return { byKeyboard, onOpenChange };
}
