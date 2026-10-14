import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

import {
  getPageScrollElement,
  useAppFrame,
} from "#/components/layout/app-layout/hooks/use-app-frame.ts";

// Reserve actual page padding and fixed footer without a table-specific minimum height.
export function useAccountViewport(root: RefObject<HTMLElement | null>, enabled: boolean) {
  const frame = useAppFrame();
  const { scrollMode, isFooterVisible, isFooterFixed } = frame.layout;
  const { headerHeight, tabsHeight, footerHeight, floatGap } = frame.geometry;
  const footerReserve = isFooterVisible && isFooterFixed ? footerHeight + floatGap : 0;
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const node = root.current;
    const scroll = getPageScrollElement();
    if (!enabled || !node || !scroll) {
      return;
    }
    const ancestors: HTMLElement[] = [];
    for (
      let parent = node.parentElement;
      parent && parent !== scroll;
      parent = parent.parentElement
    ) {
      ancestors.push(parent);
    }
    const measure = () => {
      const bottom = Number.parseFloat(getComputedStyle(scroll).paddingBottom) || 0;
      const ancestorBottom = ancestors.reduce(
        (total, parent) => total + (Number.parseFloat(getComputedStyle(parent).paddingBottom) || 0),
        0,
      );
      const top =
        node.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
      const reserve = scrollMode === "layout" ? footerReserve : Math.max(0, footerReserve - bottom);
      setHeight(Math.max(0, scroll.clientHeight - top - bottom - ancestorBottom - reserve));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    ancestors.forEach((ancestor) => observer.observe(ancestor));
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [root, enabled, scrollMode, headerHeight, tabsHeight, footerReserve]);
  return enabled ? height : undefined;
}
