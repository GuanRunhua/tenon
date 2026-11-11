import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import {
  useActivePagePath,
  usePageTabs,
  usePageTabsStore,
  usePageTabViews,
} from "#/hooks/use-page-tabs.ts";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";
import {
  TAB_PAGE_SCROLL_FRACTION,
  TAB_REVEAL_MARGIN,
  TAB_WIDTH_DURATION_S,
} from "#/lib/constants/tabs.constants.ts";
import { getTabActivateSelector, getTabSelector } from "#/lib/utils/tabs-router.util.ts";

import { useTabDrag } from "./hooks/use-tab-drag.ts";
import { TabDragOverlay } from "./tab-drag-overlay.tsx";
import { TabItem } from "./tab-item.tsx";
import { TabScrollButton } from "./tab-scroll-button.tsx";

// How far the row must scroll to show a tab with its margin; zero when it is already visible.
function getRevealDistance(viewport: DOMRect, bounds: DOMRect) {
  if (bounds.left < viewport.left + TAB_REVEAL_MARGIN) {
    return bounds.left - viewport.left - TAB_REVEAL_MARGIN;
  }
  if (bounds.right > viewport.right - TAB_REVEAL_MARGIN) {
    return bounds.right - viewport.right + TAB_REVEAL_MARGIN;
  }
  return 0;
}

// Scrolls the row until the tab shows with its margin.
function revealTab(scroller: HTMLElement | null, path: string, isReducedMotion: boolean) {
  const item = scroller?.querySelector<HTMLElement>(getTabSelector(path));
  if (!scroller || !item) {
    return;
  }
  const distance = getRevealDistance(
    scroller.getBoundingClientRect(),
    item.getBoundingClientRect(),
  );
  if (distance) {
    scroller.scrollBy({ left: distance, behavior: isReducedMotion ? "instant" : "smooth" });
  }
}

// The visible navigation has no route or persistence state; the provider also tracks hidden layouts.
export function TabBar() {
  const { t } = useTranslation(["common"]);
  const tabs = usePageTabViews();
  const config = useTenonConfig();
  const activePath = useActivePagePath();
  const notice = usePageTabs((state) => state.notice);
  const store = usePageTabsStore();
  const isReducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const drag = useTabDrag(scrollerRef);
  const overlayRef = useRef(drag.overlay);
  useLayoutEffect(() => {
    overlayRef.current = drag.overlay;
  }, [drag.overlay]);
  const [edges, setEdges] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });
  const previousTabs = useRef(tabs);
  const activeTitle = tabs.find((tab) => tab.path === activePath)?.title;

  // Drafts stay with their tabs only while the bar shows those tabs; without it, leaving asks.
  useLayoutEffect(() => store.getState().registerTabBar(), [store]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const list = listRef.current;
    if (!scroller || !list) {
      return;
    }
    // Observe both viewport and animated list width; scrollWidth changes do not resize the viewport itself.
    function updateEdges() {
      if (!scroller) {
        return;
      }
      // A 1px tolerance absorbs fractional layout widths.
      const next = {
        hasOverflow: scroller.scrollWidth > scroller.clientWidth + 1,
        canScrollLeft: scroller.scrollLeft > 1,
        canScrollRight: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1,
      };
      setEdges((before) =>
        before.hasOverflow === next.hasOverflow &&
        before.canScrollLeft === next.canScrollLeft &&
        before.canScrollRight === next.canScrollRight
          ? before
          : next,
      );
    }
    updateEdges();
    const observer = new ResizeObserver(updateEdges);
    observer.observe(scroller);
    observer.observe(list);
    scroller.addEventListener("scroll", updateEdges, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", updateEdges);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(
      () => {
        if (!overlayRef.current) {
          revealTab(scrollerRef.current, activePath, isReducedMotion);
        }
      },
      isReducedMotion ? 0 : TAB_WIDTH_DURATION_S * 1000,
    );
    return () => clearTimeout(timer);
  }, [activePath, activeTitle, isReducedMotion, tabs.length]);

  useLayoutEffect(() => {
    const before = previousTabs.current;
    previousTabs.current = tabs;
    const focusedPath =
      document.activeElement?.closest<HTMLElement>("[data-page-tab]")?.dataset.pageTab;
    if (!focusedPath || tabs.some((tab) => tab.path === focusedPath)) {
      return;
    }
    const oldIndex = before.findIndex((tab) => tab.path === focusedPath);
    const neighbor =
      before.slice(oldIndex + 1).find((tab) => tabs.some((item) => item.path === tab.path)) ??
      before.slice(0, oldIndex).findLast((tab) => tabs.some((item) => item.path === tab.path));
    scrollerRef.current
      ?.querySelector<HTMLElement>(getTabActivateSelector(neighbor?.path ?? activePath))
      ?.focus({ preventScroll: true });
  }, [activePath, tabs]);

  // The timer above measures the tab once, and a slow frame leaves the tab still growing then.
  function revealSettledTab() {
    if (!overlayRef.current) {
      revealTab(scrollerRef.current, activePath, isReducedMotion);
    }
  }

  // Explicit scrolling cannot compete with an active drag's single edge-scroll loop.
  function scrollPage(direction: -1 | 1) {
    const scroller = scrollerRef.current;
    if (scroller && !drag.overlay) {
      scroller.scrollBy({
        left: direction * scroller.clientWidth * TAB_PAGE_SCROLL_FRACTION,
        behavior: isReducedMotion ? "instant" : "smooth",
      });
    }
  }

  return (
    <nav
      aria-label={t("tabs.openPages")}
      className="page-tabs"
      data-app-tabs=""
      data-custom-height={config.layout.tabHeight !== null}
      data-tab-style={config.layout.tabStyle}
    >
      {edges.hasOverflow && (
        <TabScrollButton
          direction={-1}
          isDisabled={!edges.canScrollLeft || Boolean(drag.overlay)}
          onPress={() => scrollPage(-1)}
        />
      )}
      <motion.div ref={scrollerRef} className="page-tab-scroller" layoutScroll>
        <ul ref={listRef} className="page-tab-list">
          <AnimatePresence initial={false}>
            {tabs.map((tab) => (
              <TabItem
                key={tab.path}
                path={tab.path}
                href={tab.href}
                title={tab.title}
                isActive={tab.path === activePath}
                isArmed={drag.armedPath === tab.path}
                isDragActive={Boolean(drag.overlay)}
                placeholderWidth={
                  drag.overlay?.tab.path === tab.path ? drag.overlay.width : undefined
                }
                drag={drag.actions}
                onSettle={tab.path === activePath ? revealSettledTab : undefined}
              />
            ))}
          </AnimatePresence>
        </ul>
      </motion.div>
      {edges.hasOverflow && (
        <TabScrollButton
          direction={1}
          isDisabled={!edges.canScrollRight || Boolean(drag.overlay)}
          onPress={() => scrollPage(1)}
        />
      )}
      <output aria-live="polite" className="sr-only">
        {notice && (
          <span key={notice.id}>
            {t(`tabs.${notice.kind}`, {
              title: notice.title,
              count: notice.count,
              position: notice.position,
            })}
          </span>
        )}
      </output>
      <TabDragOverlay drag={drag} />
    </nav>
  );
}
