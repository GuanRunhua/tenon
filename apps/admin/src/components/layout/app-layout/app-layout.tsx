import { domMax, LazyMotion, MotionConfig } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Watermark } from "#/components/appearance/watermark/watermark.tsx";
import { PageTransition } from "#/components/layout/page-transition/page-transition.tsx";
import { LocaleChangeProvider } from "#/components/locale/locale-change-provider/locale-change-provider.tsx";
import { SidebarProvider } from "#/components/ui/sidebar.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { useActivePagePath, usePageTabs } from "#/hooks/use-page-tabs.ts";
import { INACTIVE_PAGE_SCROLL_ID, MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";

import { AppHeader } from "./app-header.tsx";
import { AppSidebar } from "./app-sidebar.tsx";
import { Subpanel } from "./components/subpanel/subpanel.tsx";
import { ContentColumn } from "./content-column.tsx";
import { AppFrameContext, toFrameVariables, useCreateAppFrame } from "./hooks/use-app-frame.ts";
import { PageOutlet } from "./page-outlet.tsx";

// One mounted frame; mode/profile/geometry never enter the page or session identity. The app-wide
// providers render once: the frame below them re-renders on a sidebar toggle without handing their
// readers (every motion element, tooltip and locale control) a new context.
export function AppLayout() {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <LocaleChangeProvider>
            <AppFrame />
          </LocaleChangeProvider>
        </TooltipProvider>
      </MotionConfig>
    </LazyMotion>
  );
}

function AppFrame() {
  const { t } = useTranslation(["common"]);
  const { frame, open, mobileOpen } = useCreateAppFrame();
  const {
    mainRef,
    frameRef,
    layout,
    geometryStore,
    changeOpen,
    setMobileOpen,
    projection,
    isTopFixed,
    isMobile,
  } = frame;
  const refreshEpoch = usePageTabs((state) => state.refreshEpoch);
  const pagePath = useActivePagePath();
  const contentKey = `${pagePath}:${refreshEpoch}`;
  const previousContentKey = useRef(contentKey);
  useEffect(() => {
    if (previousContentKey.current === contentKey) {
      return;
    }
    previousContentKey.current = contentKey;
    const target = mainRef.current?.querySelector("h1") ?? mainRef.current;
    target?.focus({ preventScroll: true });
  }, [contentKey, mainRef]);
  // The first paint's measured sizes, written once; the frame's observer owns them afterwards.
  const [initialVariables] = useState(() =>
    toFrameVariables(geometryStore.getState(), layout.isFooterVisible && layout.isFooterFixed),
  );
  const style: CSSProperties & Record<`--${string}`, string> = {
    ...initialVariables,
    "--app-header-stored-height": `${layout.headerHeight}px`,
    "--side-expanded-stored": `${layout.sidebarExpandedWidth}px`,
    "--side-collapsed-stored": `${layout.sidebarCollapsedWidth}px`,
    "--subpanel-stored-width": `${layout.subpanelWidth}px`,
    "--sidebar-width": "calc(var(--side-expanded-width) + 2 * var(--float-gap))",
    "--sidebar-width-icon": "var(--side-collapsed-width)",
    "--app-tab-height": layout.tabHeight === null ? "2.5rem" : `${layout.tabHeight}px`,
    "--app-footer-min-height": `${layout.footerMinHeight}px`,
  };
  return (
    <AppFrameContext.Provider value={frame}>
      <SidebarProvider
        ref={frameRef}
        open={open}
        onOpenChange={changeOpen}
        openMobile={mobileOpen}
        onOpenMobileChange={setMobileOpen}
        hasSideNavigation={projection.hasSide}
        style={style}
        data-app-frame=""
        data-navigation-mode={layout.navigationMode}
        data-scroll-mode={layout.scrollMode}
        data-top-fixed={isTopFixed}
        data-has-side={!isMobile && projection.hasSide}
        data-sidebar-state={open ? "expanded" : "collapsed"}
        data-scroll-restoration-id={
          layout.scrollMode === "layout" ? MAIN_CONTENT_ID : INACTIVE_PAGE_SCROLL_ID
        }
        className="app-frame h-dvh min-h-0 flex-col bg-canvas"
      >
        <a
          href={`#${MAIN_CONTENT_ID}`}
          className="fixed top-3 left-3 z-50 inline-flex h-10 -translate-y-[calc(100%+1rem)] items-center rounded-lg bg-brand px-3 font-medium text-brand-foreground outline-offset-2 outline-ring focus:translate-y-0 focus-visible:outline-2 motion-safe:transition-transform pointer-coarse:h-11"
          onClick={(event) => {
            event.preventDefault();
            mainRef.current?.focus();
          }}
        >
          {t("navigation.skipToContent")}
        </a>
        <Watermark />
        <AppHeader />
        <div className="app-frame-body flex min-h-0 flex-1 in-data-[scroll-mode=layout]:min-h-[calc(100dvh-var(--app-header-height)-var(--float-gap))] in-data-[scroll-mode=layout]:flex-[1_0_auto]">
          <AppSidebar />
          <Subpanel />
          <ContentColumn mainRef={mainRef}>
            <PageTransition>
              <PageOutlet key={contentKey} />
            </PageTransition>
          </ContentColumn>
        </div>
      </SidebarProvider>
    </AppFrameContext.Provider>
  );
}
