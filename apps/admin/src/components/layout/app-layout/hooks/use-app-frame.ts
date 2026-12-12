import { useMatches, useRouter, useRouterState } from "@tanstack/react-router";
import type { RouterState } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { projectNavigation } from "#/lib/utils/navigation-projection.util.ts";
import type { NavigationEntry } from "#/lib/utils/navigation-projection.util.ts";

import { useNavSections } from "./use-nav-sections.ts";

const WIDE_COLLAPSE_KEY = "tenon.sidebar";

function readWideOpen() {
  try {
    return localStorage.getItem(WIDE_COLLAPSE_KEY) !== "collapsed";
  } catch {
    return true;
  }
}

function writeWideOpen(open: boolean) {
  try {
    localStorage.setItem(WIDE_COLLAPSE_KEY, open ? "expanded" : "collapsed");
  } catch {
    /* Blocked storage keeps the current frame usable. */
  }
}

export type FrameGeometry = {
  headerHeight: number;
  headerBottom: number;
  sidebarWidth: number;
  subpanelWidth: number;
  tabsHeight: number;
  tabHeight: number;
  footerHeight: number;
  floatGap: number;
  contentLeft: number;
  contentWidth: number;
  // The sidebar state the width was measured in, so Settings knows which size is the actual one.
  isSidebarOpen: boolean;
};

// The measured sizes CSS reads; the frame's observer writes them on its element, outside React.
export function toFrameVariables(geometry: FrameGeometry, isFooterReserved: boolean) {
  return {
    "--app-header-height": `${geometry.headerHeight}px`,
    "--app-header-bottom": `${geometry.headerBottom}px`,
    "--app-tabs-height": `${geometry.tabsHeight}px`,
    "--app-side-actual-width": `${geometry.sidebarWidth}px`,
    "--app-content-left": `${geometry.contentLeft}px`,
    "--app-content-width": `${geometry.contentWidth}px`,
    "--app-footer-reserve": isFooterReserved
      ? `${geometry.footerHeight + geometry.floatGap}px`
      : "0px",
  };
}

const OUTSIDE_FRAME_GEOMETRY = createStore<FrameGeometry>(() => ({
  headerHeight: 0,
  headerBottom: 0,
  sidebarWidth: 0,
  subpanelWidth: 0,
  tabsHeight: 0,
  tabHeight: 0,
  footerHeight: 0,
  floatGap: 0,
  contentLeft: 0,
  contentWidth: 0,
  isSidebarOpen: false,
}));

// The location the frame shows: the resolved one, or the pending one before the first resolves.
function readFrameHref(state: Pick<RouterState, "location" | "resolvedLocation">) {
  return state.resolvedLocation?.href ?? state.location.href;
}

function isAnchorVisible(anchor: HTMLElement, gap: number) {
  if (!anchor.isConnected) {
    return false;
  }
  const bounds = anchor.getBoundingClientRect();
  const scrollport = anchor.closest('[data-slot="sidebar-content"]')?.getBoundingClientRect();
  const top = Math.max(gap, scrollport?.top ?? gap);
  const bottom = Math.min(window.innerHeight - gap, scrollport?.bottom ?? window.innerHeight - gap);
  return (
    bounds.bottom > top &&
    bounds.top < bottom &&
    bounds.right > gap &&
    bounds.left < window.innerWidth - gap
  );
}

// The frame, its Table view tools and D settings consume this same actual owner.
export function getPageScrollElement() {
  return (
    document.querySelector<HTMLElement>(`[data-scroll-restoration-id="${MAIN_CONTENT_ID}"]`) ??
    document.getElementById(MAIN_CONTENT_ID)
  );
}

export function useCreateAppFrame() {
  const isChanging = usePreferences((state) => state.isChanging);
  const failure = usePreferences((state) => state.failure);
  const config = useTenonConfig();
  const { layout } = config;
  const isDark = config.themeMode === "dark";
  const isWide = useMediaQuery("(min-width: 1024px)");
  const isMobile = useMediaQuery("(max-width: 767px)");
  const sections = useNavSections();
  // Structural sharing keeps match loading flags from re-rendering the frame before a page commits.
  const matchedIds: readonly string[] = useMatches({
    select: (matches) => matches.map((match) => match.routeId),
    structuralSharing: true,
  });
  const router = useRouter();
  const href = useRouterState({ select: readFrameHref });
  const navigationIdentity = useRouterState({
    select: (state) => {
      const location = state.resolvedLocation ?? state.location;
      return location.state.__TSR_key ?? location.href;
    },
  });
  const [previousNavigation, setPreviousNavigation] = useState({
    identity: navigationIdentity,
    mode: layout.navigationMode,
  });
  const [wideOpen, setWideOpen] = useState(readWideOpen);
  const [compactOpen, setCompactOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  let band = isWide ? "wide" : "compact";
  if (isMobile) {
    band = "mobile";
  }
  const [previousBand, setPreviousBand] = useState(band);
  const [browse, setBrowse] = useState<{
    href: string;
    mode: typeof layout.navigationMode;
    primary?: string;
    secondary?: string;
  }>();
  const currentBrowse =
    browse?.href === href && browse.mode === layout.navigationMode ? browse : undefined;
  const projection = useMemo(
    () =>
      projectNavigation(
        sections,
        matchedIds,
        layout.navigationMode,
        currentBrowse?.primary,
        currentBrowse?.secondary,
      ),
    [sections, matchedIds, layout.navigationMode, currentBrowse?.primary, currentBrowse?.secondary],
  );
  const [floating, setFloating] = useState<{
    href: string;
    mode: typeof layout.navigationMode;
    anchor: HTMLElement;
    open: boolean;
  }>();
  if (
    previousNavigation.identity !== navigationIdentity ||
    previousNavigation.mode !== layout.navigationMode
  ) {
    setPreviousNavigation({ identity: navigationIdentity, mode: layout.navigationMode });
    setBrowse(undefined);
    setFloating((before) => (before ? { ...before, open: false } : before));
  }
  if (previousBand !== band) {
    setPreviousBand(band);
    setCompactOpen(false);
    setMobileOpen(false);
    setFloating((before) => (before ? { ...before, open: false } : before));
  }
  const panelAnchor = floating?.anchor;
  const isPanelPinned =
    !isMobile && isWide && layout.isSubpanelPinned && projection.panelItems.length > 0;
  const isPanelFloating =
    !isMobile &&
    !isPanelPinned &&
    projection.panelItems.length > 0 &&
    floating?.open === true &&
    floating.href === href &&
    floating.mode === layout.navigationMode;
  const frameRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollOwnerRef = useRef<HTMLElement | null>(null);
  const scrollPosition = useRef<{ owner: HTMLElement; offset: number } | undefined>(undefined);
  const previousScrollMode = useRef(layout.scrollMode);
  const utilitiesSize = useRef({ width: 0, naturalWidth: 0 });
  const open = isWide ? wideOpen : compactOpen;
  // Measured sizes change on every frame of a sidebar move, so they live outside React state:
  // readers select one field each and re-render only when it changes.
  const [geometryStore] = useState(() =>
    createStore<FrameGeometry>(() => ({
      headerHeight: layout.headerHeight,
      headerBottom: layout.headerHeight + 12,
      sidebarWidth: layout.sidebarExpandedWidth,
      subpanelWidth: layout.subpanelWidth,
      tabsHeight: 0,
      tabHeight: 0,
      footerHeight: 0,
      floatGap: 12,
      contentLeft: 0,
      contentWidth: 0,
      isSidebarOpen: open,
    })),
  );
  const changeOpen = useCallback(
    (next: boolean) => {
      if (isWide) {
        setWideOpen(next);
        writeWideOpen(next);
      } else {
        setCompactOpen(next);
      }
    },
    [isWide],
  );
  // D calls this only after the confirmed whole reset ACK, including from mobile/no-side scenes.
  const resetWideCollapse = useCallback(() => {
    setWideOpen(true);
    writeWideOpen(true);
  }, []);
  // Handlers stamp the href they run at rather than close over the rendered one, so a URL change
  // that keeps the page (a table's search or sort) leaves the frame value as it was.
  function browseEntry(entry: NavigationEntry, anchor: HTMLElement, isSecondary = false) {
    const href = readFrameHref(router.state);
    setBrowse({
      href,
      mode: layout.navigationMode,
      primary: isSecondary ? projection.selectedPrimaryId : entry.id,
      secondary: isSecondary ? entry.id : undefined,
    });
    if (entry.children.length) {
      setFloating({
        href,
        mode: layout.navigationMode,
        anchor,
        open: !(isPanelFloating && floating?.anchor === anchor),
      });
    }
  }
  function closeFloating() {
    setFloating((before) => (before ? { ...before, open: false } : before));
  }
  const getPanelFocusTarget = useCallback(() => {
    return panelAnchor && isAnchorVisible(panelAnchor, geometryStore.getState().floatGap)
      ? panelAnchor
      : document.querySelector<HTMLElement>("[data-nav-toggle]");
  }, [panelAnchor, geometryStore]);
  function openFloating() {
    const id = projection.isSecondaryRail
      ? projection.selectedSecondaryId
      : projection.selectedPrimaryId;
    const anchor = panelAnchor?.isConnected
      ? panelAnchor
      : Array.from(document.querySelectorAll<HTMLElement>("[data-nav-entry]")).find(
          (element) => element.dataset.navEntry === id,
        );
    if (anchor) {
      setFloating({
        href: readFrameHref(router.state),
        mode: layout.navigationMode,
        anchor,
        open: true,
      });
    }
  }

  useLayoutEffect(() => {
    function rememberScroll(event: Event) {
      const owner = scrollOwnerRef.current;
      if (!owner || event.target !== owner) {
        return;
      }
      scrollPosition.current = { owner, offset: owner.scrollTop };
    }
    document.addEventListener("scroll", rememberScroll, true);
    return () => document.removeEventListener("scroll", rememberScroll, true);
  }, []);

  useLayoutEffect(() => {
    const owner = layout.scrollMode === "content" ? mainRef.current : frameRef.current;
    const retired = scrollOwnerRef.current;
    // Only transfer the currently displayed offset. Router remains the sole full-href history cache.
    if (retired && owner && retired !== owner && previousScrollMode.current !== layout.scrollMode) {
      const position = scrollPosition.current;
      const before = position?.owner === retired ? position.offset : retired.scrollTop;
      retired.scrollTop = 0;
      // Both modes retain Header/tabs in normal flow. Their shared raw offset also matches Router's cache.
      owner.scrollTop = before;
      scrollOwnerRef.current = owner;
      // Register the new actual target before a synchronous navigation can snapshot history.
      owner.dispatchEvent(new Event("scroll"));
    }
    scrollOwnerRef.current = owner;
    if (owner) {
      scrollPosition.current = { owner, offset: owner.scrollTop };
    }
    previousScrollMode.current = layout.scrollMode;
  }, [layout.scrollMode]);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) {
      return;
    }
    function measure() {
      if (!frame) {
        return;
      }
      const header = headerRef.current?.getBoundingClientRect();
      const tabs = frame.querySelector<HTMLElement>("[data-app-tabs]");
      const footer = frame.querySelector<HTMLElement>("[data-app-footer]");
      const side = frame.querySelector<HTMLElement>('[data-slot="sidebar-inner"]');
      const drawer = mobileOpen
        ? document.querySelector<HTMLElement>('[data-mobile="true"]')
        : null;
      const panel = document.querySelector<HTMLElement>("[data-app-subpanel]");
      const content = mainRef.current?.getBoundingClientRect();
      const contentLeft = content?.left ?? 0;
      const contentWidth = content?.width ?? 0;
      // Fixed footer width reads --app-content-width; publish the measured column box first so
      // footer height is measured at the actual column width rather than the initial 0px.
      const leftVar = `${contentLeft}px`;
      const widthVar = `${contentWidth}px`;
      if (frame.style.getPropertyValue("--app-content-left") !== leftVar) {
        frame.style.setProperty("--app-content-left", leftVar);
      }
      if (frame.style.getPropertyValue("--app-content-width") !== widthVar) {
        frame.style.setProperty("--app-content-width", widthVar);
      }
      const utilities = frame.querySelector<HTMLElement>("[data-app-utilities]");
      if (
        utilities &&
        (utilitiesSize.current.width !== utilities.clientWidth ||
          utilitiesSize.current.naturalWidth !== utilities.scrollWidth)
      ) {
        utilitiesSize.current = {
          width: utilities.clientWidth,
          naturalWidth: utilities.scrollWidth,
        };
        if (!utilities.contains(document.activeElement)) {
          utilities.scrollLeft = Math.max(0, utilities.scrollWidth - utilities.clientWidth);
        }
      }
      const savedGap = Number.parseFloat(
        getComputedStyle(frame).getPropertyValue("--tn-float-gap"),
      );
      const gap = Number.isFinite(savedGap) ? savedGap : 12;
      let sidebarWidth = 0;
      if (isMobile) {
        sidebarWidth = drawer?.getBoundingClientRect().width ?? 0;
      } else if (projection.hasSide) {
        sidebarWidth =
          side?.getBoundingClientRect().width ||
          (open ? layout.sidebarExpandedWidth : layout.sidebarCollapsedWidth);
      }
      const next: FrameGeometry = {
        headerHeight: header?.height || layout.headerHeight,
        headerBottom: Math.max(0, header?.bottom ?? layout.headerHeight + gap),
        sidebarWidth,
        subpanelWidth:
          isPanelPinned || isPanelFloating ? (panel?.getBoundingClientRect().width ?? 0) : 0,
        tabsHeight: tabs
          ? tabs.getBoundingClientRect().height +
            (Number.parseFloat(getComputedStyle(tabs).marginBottom) || 0)
          : 0,
        tabHeight:
          tabs?.querySelector<HTMLElement>(".page-tab-body")?.getBoundingClientRect().height ?? 0,
        footerHeight: footer?.getBoundingClientRect().height ?? 0,
        floatGap: gap,
        contentLeft,
        contentWidth,
        isSidebarOpen: open,
      };
      const variables = toFrameVariables(next, layout.isFooterVisible && layout.isFooterFixed);
      for (const [property, value] of Object.entries(variables)) {
        if (frame.style.getPropertyValue(property) !== value) {
          frame.style.setProperty(property, value);
        }
      }
      const before = geometryStore.getState();
      if (Object.keys(next).some((key) => Reflect.get(before, key) !== Reflect.get(next, key))) {
        geometryStore.setState(next, true);
      }
      if (isPanelFloating && panelAnchor) {
        if (!isAnchorVisible(panelAnchor, gap)) {
          const active = document.activeElement;
          const ownsFocus =
            active === document.body ||
            active === panelAnchor ||
            (active instanceof Node && panel?.contains(active));
          closeFloating();
          if (ownsFocus) {
            getPanelFocusTarget()?.focus({ preventScroll: true });
          }
        }
      }
    }
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [
      frame,
      headerRef.current,
      contentRef.current,
      mainRef.current,
      frame.querySelector("[data-app-tabs]"),
      frame.querySelector("[data-app-footer]"),
      frame.querySelector('[data-slot="sidebar-inner"]'),
      frame.querySelector("[data-app-utilities]"),
      document.querySelector("[data-app-subpanel]"),
    ]) {
      if (element) {
        observer.observe(element);
      }
    }
    const drawer = document.querySelector('[data-mobile="true"]');
    if (drawer) {
      observer.observe(drawer);
    }
    document.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [
    layout,
    config.tokens.typography.fontFamily,
    config.tokens.typography.rootFontSizePx,
    config.tokens.floating.gapPx,
    isMobile,
    isWide,
    open,
    mobileOpen,
    projection.hasSide,
    isPanelPinned,
    isPanelFloating,
    panelAnchor,
    getPanelFocusTarget,
    geometryStore,
  ]);
  const sideRegion: "dark" | "light" = isDark || layout.isDarkSidebarEnabled ? "dark" : "light";
  return {
    // The sidebar's open states feed SidebarProvider, whose context is where components read them;
    // kept out of the frame value, a toggle leaves every frame reader alone.
    open,
    mobileOpen,
    frame: {
      config,
      layout,
      sections,
      matchedIds,
      projection,
      isWide,
      isMobile,
      changeOpen,
      setMobileOpen,
      isChanging,
      isRecoveryRequired: failure !== undefined && failure.kind !== "rejected",
      applicability: {
        mobileDrawer: isMobile,
        side: !isMobile && projection.hasSide,
        subpanel: !isMobile && (isPanelPinned || isPanelFloating),
        subpanelFloatOnly: !isMobile && !isWide && projection.panelItems.length > 0,
        sidebarDimensions: !isMobile && projection.hasSide,
        subpanelDimensions: !isMobile && projection.panelItems.length > 0,
        subpanelPin: isWide && projection.panelItems.length > 0,
        fixedTop: layout.scrollMode === "layout",
        tabHeight: !isMobile && layout.isTabBarVisible,
        footerDimensions: layout.isFooterVisible,
        darkSidebar:
          !isDark && (isMobile || projection.hasSide || isPanelPinned || isPanelFloating),
      },
      resetWideCollapse,
      browseEntry,
      closeFloating,
      openFloating,
      panelAnchor,
      getPanelFocusTarget,
      isPanelPinned,
      isPanelFloating,
      sideRegion,
      geometryStore,
      frameRef,
      headerRef,
      mainRef,
      contentRef,
      isTopFixed: layout.scrollMode === "content" || layout.isHeaderAndTabsFixed,
      hasNavigationToggle: isMobile || projection.hasSide,
    },
  };
}

export const AppFrameContext = createContext<ReturnType<typeof useCreateAppFrame>["frame"] | null>(
  null,
);
export function useOptionalAppFrame() {
  return useContext(AppFrameContext);
}
export function useAppFrame() {
  const frame = useOptionalAppFrame();
  if (!frame) {
    throw new Error("App frame context is required");
  }
  return frame;
}
// One measured size; outside a frame every size reads 0.
export function useFrameGeometry<Value>(select: (geometry: FrameGeometry) => Value): Value {
  return useStore(useOptionalAppFrame()?.geometryStore ?? OUTSIDE_FRAME_GEOMETRY, select);
}
