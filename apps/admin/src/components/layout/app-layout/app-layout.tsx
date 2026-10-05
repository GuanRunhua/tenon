import { Outlet } from "@tanstack/react-router";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { SidebarProvider } from "#/components/ui/sidebar.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useActivePagePath, usePageTabs } from "#/hooks/use-page-tabs.ts";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";

import { AppHeader } from "./app-header.tsx";
import { AppSidebar } from "./app-sidebar.tsx";
import { NavigationProgress } from "./navigation-progress.tsx";

const SIDEBAR_STORAGE_KEY = "tenon.sidebar";

// The floating panel is 16rem wide; the sidebar width includes the gap around it. The icon rail's
// panel is 64px, which centres a 40px item with 12px on each side (10px around 44px on touch).
const SIDEBAR_SIZES: CSSProperties & Record<`--${string}`, string> = {
  "--sidebar-width": "calc(16rem + 2 * var(--float-gap))",
  "--sidebar-width-icon": "4rem",
};

// The signed-in layout: a grey canvas with the floating sidebar, the top-bar card and a scrolling
// `main`. From 1024px the sidebar opens by default and remembers a manual collapse; between 768px
// and 1024px it starts as the icon rail and expands only until reload; below 768px it is a drawer.
export function AppLayout() {
  const { t } = useTranslation(["common"]);
  // Only an explicit refresh replaces the page; other tab changes never re-render the layout.
  const refreshEpoch = usePageTabs((state) => state.refreshEpoch);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [isDesktopOpen, setIsDesktopOpen] = useState(readDesktopOpen);
  const [isTabletOpen, setIsTabletOpen] = useState(false);
  // Crossing the 1024px breakpoint drops a temporary tablet expansion.
  const [isDesktopBefore, setIsDesktopBefore] = useState(isDesktop);
  if (isDesktopBefore !== isDesktop) {
    setIsDesktopBefore(isDesktop);
    setIsTabletOpen(false);
  }
  const mainRef = useRef<HTMLElement>(null);
  // The rendered page's path; it changes in the same render as the page, unlike the location,
  // which changes when navigation starts.
  const pagePath = useActivePagePath();
  const contentKey = `${pagePath}:${refreshEpoch}`;
  const previousContentKey = useRef(contentKey);
  // Navigation and explicit refresh replace this content; focus the new heading after either.
  // Initial loading and ordinary preference/title updates keep the browser's existing focus.
  useEffect(() => {
    if (previousContentKey.current === contentKey) {
      return;
    }
    previousContentKey.current = contentKey;
    const target = mainRef.current?.querySelector("h1") ?? mainRef.current;
    target?.focus({ preventScroll: true });
  }, [contentKey]);

  // Collapsing on a wide screen is remembered; a tablet expansion stays in component state.
  function changeOpen(isOpen: boolean) {
    if (isDesktop) {
      setIsDesktopOpen(isOpen);
      writeDesktopOpen(isOpen);
    } else {
      setIsTabletOpen(isOpen);
    }
  }

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <SidebarProvider
            open={isDesktop ? isDesktopOpen : isTabletOpen}
            onOpenChange={changeOpen}
            style={SIDEBAR_SIZES}
            className="h-dvh min-h-0 bg-canvas"
          >
            <a
              href={`#${MAIN_CONTENT_ID}`}
              className="fixed top-3 left-3 z-50 inline-flex h-10 -translate-y-[calc(100%+1rem)] items-center rounded-lg bg-brand px-3 font-medium text-brand-foreground outline-offset-2 outline-ring focus:translate-y-0 focus-visible:outline-2 motion-safe:transition-transform pointer-coarse:h-11"
              onClick={(event) => {
                // Move focus without a hash change, which the router would treat as navigation.
                event.preventDefault();
                mainRef.current?.focus();
              }}
            >
              {t("navigation.skipToContent")}
            </a>
            <AppSidebar />
            <div className="flex min-w-0 flex-1 flex-col pr-(--float-gap) max-md:pl-(--float-gap)">
              <AppHeader />
              <div className="relative flex min-h-0 flex-1 flex-col">
                <NavigationProgress />
                <main
                  ref={mainRef}
                  id={MAIN_CONTENT_ID}
                  tabIndex={-1}
                  data-scroll-restoration-id={MAIN_CONTENT_ID}
                  className="min-h-0 flex-1 overflow-y-auto outline-none"
                >
                  {/* Keyed by page and explicit refresh, so each enters once; errors and 404 render here too. */}
                  <div
                    key={contentKey}
                    className="animate-in p-4 duration-150 ease-out fade-in slide-in-from-bottom-1 motion-reduce:animate-none md:p-6"
                  >
                    <Outlet />
                  </div>
                </main>
              </div>
            </div>
          </SidebarProvider>
        </TooltipProvider>
      </MotionConfig>
    </LazyMotion>
  );
}

// Blocked storage falls back to an open sidebar; the preference is only a convenience.
function readDesktopOpen() {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) !== "collapsed";
  } catch {
    return true;
  }
}

// Remembers a wide-screen collapse across reloads; a tablet expansion never reaches it.
function writeDesktopOpen(isOpen: boolean) {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, isOpen ? "expanded" : "collapsed");
  } catch {
    // Remembering the sidebar is optional; the toggle still works for this page.
  }
}
