import { useEffect, useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

import {
  getPageScrollElement,
  useFrameGeometry,
  useOptionalAppFrame,
} from "#/components/layout/app-layout/hooks/use-app-frame.ts";

type StickyHeaderRefs = {
  // Carries --page-title-row-height for the layer below the title row.
  header: RefObject<HTMLElement | null>;
  // Sits where the title row starts, so it leaves the scroll area once the row sticks.
  sentinel: RefObject<HTMLElement | null>;
  titleRow: RefObject<HTMLElement | null>;
  // The second sticky layer: the section tabs, or the stuck separator without them.
  below: RefObject<HTMLElement | null>;
};

// Publishes the stuck header's height for scroll padding while the sticky header is active and
// reports whether the title row has stuck.
export function useStickyHeader(
  enabled: boolean,
  { header, sentinel, titleRow, below }: StickyHeaderRefs,
) {
  const frame = useOptionalAppFrame();
  const scrollMode = frame?.layout.scrollMode;
  const isTopFixed = frame?.isTopFixed;
  const headerHeight = useFrameGeometry((geometry) => geometry.headerHeight);
  const tabsHeight = useFrameGeometry((geometry) => geometry.tabsHeight);
  const [isStuck, setIsStuck] = useState(false);
  useLayoutEffect(() => {
    const element = header.current;
    const row = titleRow.current;
    if (!enabled || !element || !row) {
      return;
    }
    const layer = below.current;
    const root = document.documentElement.style;
    const measure = () => {
      const rowHeight = row.getBoundingClientRect().height;
      element.style.setProperty("--page-title-row-height", `${rowHeight}px`);
      root.setProperty(
        "--page-sticky-header-height",
        `${rowHeight + (layer?.getBoundingClientRect().height ?? 0)}px`,
      );
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(row);
    if (layer) {
      observer?.observe(layer);
    }
    return () => {
      observer?.disconnect();
      element.style.removeProperty("--page-title-row-height");
      root.removeProperty("--page-sticky-header-height");
    };
  }, [enabled, header, titleRow, below]);
  useEffect(() => {
    const target = sentinel.current;
    const row = titleRow.current;
    if (!enabled || !target || !row || typeof IntersectionObserver === "undefined") {
      return;
    }
    // The row's resolved sticky offset from the top of the page scroll area.
    const offset = Number.parseFloat(getComputedStyle(row).top) || 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) {
          setIsStuck(
            !entry.isIntersecting &&
              entry.boundingClientRect.top < (entry.rootBounds?.top ?? Number.NEGATIVE_INFINITY),
          );
        }
      },
      { root: getPageScrollElement(), rootMargin: `${-offset}px 0px 0px 0px` },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [enabled, sentinel, titleRow, scrollMode, isTopFixed, headerHeight, tabsHeight]);
  return enabled && isStuck;
}
