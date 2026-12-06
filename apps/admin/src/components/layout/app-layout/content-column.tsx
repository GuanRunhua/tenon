import type { ReactNode, RefObject } from "react";

import { TabBar } from "#/components/layout/tab-bar/tab-bar.tsx";
import { INACTIVE_PAGE_SCROLL_ID, MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

import { AppFooter } from "./components/app-footer/app-footer.tsx";
import { useAppFrame } from "./hooks/use-app-frame.ts";
import { NavigationProgress } from "./navigation-progress.tsx";

type ContentColumnProps = { mainRef: RefObject<HTMLElement | null>; children: ReactNode };

// The column beside the sidebar: the page tabs from 768px above the scrolling `main`. The canvas
// surface puts content on the canvas below a tab strip panel; the panel surface puts it in one
// floating panel that the selected tab joins. The page arrives as children from the layout, so an
// appearance change re-renders this column without re-rendering the page.
export function ContentColumn({ mainRef, children }: ContentColumnProps) {
  const { isMobile, config, contentRef } = useAppFrame();
  const { contentSurface } = config.layout;
  // Same breakpoint as the sidebar drawer, so no width shows neither layout.
  const hasTabs = !isMobile && config.layout.isTabBarVisible;
  const isPanel = contentSurface === "panel";
  return (
    <div
      ref={contentRef}
      data-content-surface={contentSurface}
      className={cn(
        "app-content-column flex min-w-0 flex-1 flex-col pt-(--tn-float-gap) pr-(--tn-float-gap) in-data-[has-side=false]:pl-(--tn-float-gap) max-md:pl-(--tn-float-gap)",
        isPanel && "pb-(--tn-float-gap)",
      )}
    >
      {hasTabs && <TabBar />}
      {/* The panel clips the navigation progress bar to its corners. Its forced-colors edge is an
          inset outline rather than a border, so content starts where it does on the canvas. */}
      <div
        className={cn(
          "app-content-body relative flex min-h-0 flex-1 flex-col in-data-[scroll-mode=layout]:min-h-auto in-data-[scroll-mode=layout]:overflow-clip",
          isPanel &&
            "overflow-hidden rounded-(--tn-float-radius) bg-tn-panel shadow-tn-float outline-1 -outline-offset-1 outline-transparent",
        )}
      >
        <NavigationProgress />
        <main
          ref={mainRef}
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          data-scroll-restoration-id={
            config.layout.scrollMode === "content" ? MAIN_CONTENT_ID : INACTIVE_PAGE_SCROLL_ID
          }
          className="app-content-main min-h-0 flex-1 outline-none in-data-[scroll-mode=layout]:min-h-auto in-data-[scroll-mode=layout]:overflow-visible"
        >
          {children}
          {config.layout.isFooterVisible && <AppFooter />}
        </main>
      </div>
    </div>
  );
}
