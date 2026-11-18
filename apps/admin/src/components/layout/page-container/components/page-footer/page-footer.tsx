import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

import {
  useFrameGeometry,
  useOptionalAppFrame,
} from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

type PageFooterProps = { actions: ReactNode; sticky: boolean; inert: boolean };

// The page's footer toolbar. A sticky bar follows a short body and sticks to the bottom of the page
// scroll area, above a fixed app footer, once the body overflows; it publishes the space a
// bottom-anchored overlay such as a toast must clear. An inline bar simply follows the body.
export function PageFooter({ actions, sticky, inert }: PageFooterProps) {
  const frame = useOptionalAppFrame();
  const footerHeight = useFrameGeometry((geometry) => geometry.footerHeight);
  const floatGap = useFrameGeometry((geometry) => geometry.floatGap);
  // The bar's bottom offset, the same reserve the frame sets as --app-footer-reserve.
  const footerReserve =
    frame?.layout.isFooterVisible && frame.layout.isFooterFixed ? footerHeight + floatGap : 0;
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = bar.current;
    if (!sticky || !element) {
      return;
    }
    const root = document.documentElement.style;
    const publish = () =>
      root.setProperty(
        "--page-footer-toolbar-height",
        `${element.getBoundingClientRect().height + footerReserve}px`,
      );
    publish();
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(publish);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.removeProperty("--page-footer-toolbar-height");
    };
  }, [sticky, footerReserve]);
  return (
    <div
      ref={bar}
      inert={inert}
      className={cn(
        "mt-6 flex flex-wrap justify-end gap-2 border-t",
        sticky
          ? // Bleeds to the page gutters and the bottom gap, flush with the bottom of the page area.
            "sticky bottom-(--app-footer-reserve) z-(--tn-z-sticky) -mx-(--page-inline-gutter) -mb-(--page-bottom-gap) bg-(--page-surface) px-(--page-inline-gutter) py-3"
          : "pt-3",
      )}
    >
      {actions}
    </div>
  );
}
