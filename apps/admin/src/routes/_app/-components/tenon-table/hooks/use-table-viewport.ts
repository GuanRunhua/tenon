import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

import {
  getPageScrollElement,
  useOptionalAppFrame,
} from "#/components/layout/app-layout/hooks/use-app-frame.ts";

// The list owns its geometry; main and real ancestors provide layout without a page-supplied size.
export function useTableViewport(cardRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const frame = useOptionalAppFrame();
  const scrollMode = frame?.layout.scrollMode;
  const headerHeight = frame?.geometry.headerHeight;
  const tabsHeight = frame?.geometry.tabsHeight;
  const footerReserve =
    frame?.layout.isFooterVisible && frame.layout.isFooterFixed
      ? frame.geometry.footerHeight + frame.geometry.floatGap
      : 0;
  const [available, setAvailable] = useState<number>();
  useLayoutEffect(() => {
    const card = cardRef.current;
    const main = getPageScrollElement();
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
      const reserve = scrollMode === "layout" ? footerReserve : Math.max(0, footerReserve - bottom);
      const next = Math.max(320, main.clientHeight - top - bottom - parentBottom - reserve);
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
  }, [cardRef, enabled, scrollMode, footerReserve, headerHeight, tabsHeight]);
  return enabled ? available : undefined;
}
