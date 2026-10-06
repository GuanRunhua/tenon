import type { ReactNode, RefObject } from "react";

import { TabBar } from "#/components/layout/tab-bar/tab-bar.tsx";
import { useSidebar } from "#/components/ui/sidebar.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

import { NavigationProgress } from "./navigation-progress.tsx";

type ContentColumnProps = { mainRef: RefObject<HTMLElement | null>; children: ReactNode };

// The column beside the sidebar: the page tabs from 768px above the scrolling `main`. The canvas
// surface puts content on the canvas below a tab strip panel; the panel surface puts it in one
// floating panel that the selected tab joins. The page arrives as children from the layout, so an
// appearance change re-renders this column without re-rendering the page.
export function ContentColumn({ mainRef, children }: ContentColumnProps) {
  const { isMobile } = useSidebar();
  const { appearance } = useAppearance();
  const { contentSurface } = appearance.layout;
  // Same breakpoint as the sidebar drawer, so no width shows neither layout.
  const hasTabs = !isMobile && appearance.layout.tabs;
  const isPanel = contentSurface === "panel";
  return (
    <div
      data-content-surface={contentSurface}
      className={cn(
        "flex min-w-0 flex-1 flex-col pt-(--float-gap) pr-(--float-gap) max-md:pl-(--float-gap)",
        isPanel && "pb-(--float-gap)",
      )}
    >
      {hasTabs && <TabBar />}
      {/* The panel clips the navigation progress bar to its corners. Its forced-colors edge is an
          inset outline rather than a border, so content starts where it does on the canvas. */}
      <div
        className={cn(
          "relative flex min-h-0 flex-1 flex-col",
          isPanel &&
            "overflow-hidden rounded-(--float-radius) bg-panel shadow-float outline-1 -outline-offset-1 outline-transparent",
        )}
      >
        <NavigationProgress />
        <main
          ref={mainRef}
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          data-scroll-restoration-id={MAIN_CONTENT_ID}
          className="min-h-0 flex-1 overflow-y-auto outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
