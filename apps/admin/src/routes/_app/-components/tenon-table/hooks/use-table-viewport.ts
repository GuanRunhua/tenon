import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";

// The list owns its geometry; main and real ancestors provide layout without a page-supplied size.
export function useTableViewport(cardRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const [available, setAvailable] = useState<number>();
  useLayoutEffect(() => {
    const card = cardRef.current;
    const main = document.getElementById(MAIN_CONTENT_ID);
    if (!enabled || !card || !main) {
      return;
    }
    const composite = card.parentElement;
    const parent = composite?.parentElement;
    // Page padding can live outside main on canvas and panel layouts.
    const measure = () => {
      const bottom = Number.parseFloat(getComputedStyle(main).paddingBottom) || 0;
      const parentBottom =
        parent && parent !== main
          ? Number.parseFloat(getComputedStyle(parent).paddingBottom) || 0
          : 0;
      const top =
        card.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      const next = Math.max(320, main.clientHeight - top - bottom - parentBottom);
      setAvailable((previous) => (previous === next ? previous : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(main);
    if (composite) {
      observer.observe(composite);
    }
    if (parent && parent !== main) {
      observer.observe(parent);
    }
    return () => observer.disconnect();
  }, [cardRef, enabled]);
  return enabled ? available : undefined;
}
