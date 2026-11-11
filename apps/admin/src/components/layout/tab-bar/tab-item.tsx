import { Button } from "@base-ui/react/button";
import { RiCloseLine, RiHome4Line } from "@remixicon/react";
import { AnimatePresence, motion, PresenceContext, useIsPresent } from "motion/react";
import type { KeyboardEvent } from "react";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { ContextMenu, ContextMenuTrigger } from "#/components/ui/context-menu.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { usePageTabs } from "#/hooks/use-page-tabs.ts";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";
import {
  HOME_TAB,
  TAB_MIN_WIDTH,
  TAB_OPEN_DURATION_S,
  TAB_TITLE_DURATION_S,
  TAB_WIDTH_DURATION_S,
} from "#/lib/constants/tabs.constants.ts";

import type { TabDragActions } from "./hooks/use-tab-drag.ts";
import { TabMenu } from "./tab-menu.tsx";

type TabItemProps = {
  path: string;
  href: string;
  title: string;
  isActive: boolean;
  isArmed: boolean;
  isDragActive: boolean;
  // The dragged tab keeps its slot at the width it had when the drag began.
  placeholderWidth: number | undefined;
  drag: TabDragActions;
  // Runs when the tab's width and opacity animation completes.
  onSettle: (() => void) | undefined;
};

// Actual font and independent control measurements define width; a title never scales during layout
// motion. Every tab re-renders when the list changes: Motion measures layout on render, which is how
// neighbours slide aside, so memoizing a tab would freeze those animations.
export function TabItem({
  path,
  href,
  title,
  isActive,
  isArmed,
  isDragActive,
  placeholderWidth,
  drag,
  onSettle,
}: TabItemProps) {
  const { t } = useTranslation(["common"]);
  const config = useTenonConfig();
  const isBusy = usePageTabs((state) => state.isBusy);
  const activateTab = usePageTabs((state) => state.activateTab);
  const closeTabs = usePageTabs((state) => state.closeTabs);
  // A stored or live draft marks the tab with a primary dot.
  const hasDraft = usePageTabs((state) => state.draftPaths.includes(path));
  const isReducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const isPresent = useIsPresent();
  // Motion's public presence context marks children rendered with the bar's AnimatePresence, which
  // has `initial={false}`; motion is pinned, and this mirrors how it skips their entry animation.
  const presence = useContext(PresenceContext);
  const tab = useMemo(() => ({ path, href, title }), [path, href, title]);
  const isHome = path === HOME_TAB.path;
  const isPlaceholder = placeholderWidth !== undefined;
  const measureRef = useRef<HTMLSpanElement>(null);
  const activateRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Home and tabs present when the bar mounted take their first measured width at once, instead of
  // growing from the placeholder.
  const [isFirstWidthInstant] = useState(isHome || presence?.initial === false);
  const [width, setWidth] = useState<{ value: number; isFirst: boolean }>();
  const [hasEntered, setHasEntered] = useState(isFirstWidthInstant);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isTooltipOpen, setIsTooltipOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement>();
  const [menuOpener, setMenuOpener] = useState<HTMLElement>();

  useLayoutEffect(() => {
    const measure = measureRef.current;
    const activate = activateRef.current;
    if (!measure || !activate) {
      return;
    }
    // Every part is measured from the rendered controls, so the width follows the root font size
    // and coarse-pointer sizes; fonts and media changes trigger remeasurement.
    function updateWidth() {
      if (!measure || !activate) {
        return;
      }
      const style = getComputedStyle(activate);
      const icon = activate.querySelector("svg");
      const iconWidth = icon ? icon.getBoundingClientRect().width + parseFloat(style.columnGap) : 0;
      const dot = activate.querySelector("[data-tab-draft]");
      const dotWidth = dot
        ? dot.getBoundingClientRect().width +
          (parseFloat(getComputedStyle(dot).marginInlineEnd) || 0) +
          (parseFloat(style.columnGap) || 0)
        : 0;
      const controlWidth = closeRef.current?.getBoundingClientRect().width ?? 0;
      const natural =
        Math.ceil(measure.getBoundingClientRect().width) +
        parseFloat(style.paddingLeft) +
        parseFloat(style.paddingRight) +
        iconWidth +
        dotWidth +
        controlWidth;
      const minimum = Math.max(TAB_MIN_WIDTH, parseFloat(style.minWidth) + controlWidth);
      const next = Math.min(config.layout.tabMaxWidth, Math.max(minimum, natural));
      setWidth((previous) =>
        previous?.value === next ? previous : { value: next, isFirst: previous === undefined },
      );
    }
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(measure);
    if (closeRef.current) {
      observer.observe(closeRef.current);
    }
    return () => observer.disconnect();
  }, [
    config.layout.tabMaxWidth,
    title,
    hasDraft,
    config.tokens.typography.fontFamily,
    config.tokens.typography.rootFontSizePx,
  ]);

  // Keyboard and a held touch open the menu beneath the activation control, from either control.
  function openMenuAt(trigger: HTMLElement) {
    setMenuAnchor(trigger.querySelector<HTMLElement>("[data-tab-activate]") ?? trigger);
    setIsMenuOpen(true);
  }

  // Shift+F10 uses the public controlled menu and its real trigger as the positioner anchor; closing
  // the menu returns focus to the control that opened it.
  function openKeyboardMenu(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) {
      return;
    }
    event.preventDefault();
    drag.end();
    drag.clearTouchOrigin();
    setMenuOpener(event.target instanceof HTMLElement ? event.target : undefined);
    openMenuAt(event.currentTarget);
  }

  function getWidthDuration() {
    if (isReducedMotion) {
      return 0;
    }
    if (!isPresent) {
      return TAB_OPEN_DURATION_S;
    }
    if (isFirstWidthInstant && width?.isFirst !== false) {
      return 0;
    }
    return hasEntered ? TAB_WIDTH_DURATION_S : TAB_OPEN_DURATION_S;
  }

  return (
    <ContextMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
      <ContextMenuTrigger
        render={
          <motion.li
            layout={isPlaceholder ? false : "position"}
            initial={isHome ? false : { width: 0, opacity: 0 }}
            animate={{
              width: placeholderWidth ?? width?.value ?? TAB_MIN_WIDTH,
              opacity: 1,
            }}
            exit={{ width: 0, opacity: 0 }}
            transition={{
              width: { duration: getWidthDuration() },
              opacity: { duration: isReducedMotion ? 0 : TAB_OPEN_DURATION_S },
              layout: { duration: isReducedMotion ? 0 : TAB_WIDTH_DURATION_S },
            }}
            onAnimationComplete={() => {
              setHasEntered(true);
              onSettle?.();
            }}
          />
        }
        className="page-tab"
        data-page-tab={path}
        data-active={isActive}
        data-present={isPresent}
        data-placeholder={isPlaceholder}
        data-armed={isArmed}
        inert={!isPresent}
        onPointerDown={(event) => {
          const trigger = event.currentTarget;
          drag.begin(event, tab, () => {
            setMenuOpener(undefined);
            openMenuAt(trigger);
          });
        }}
        onKeyDown={openKeyboardMenu}
        onTouchStart={(event) => {
          if (!isHome) {
            event.preventBaseUIHandler();
          }
        }}
        onTouchEnd={(event) => {
          // Releasing Home's long-press menu must not synthesize a click that refocuses its trigger.
          if (isHome && isMenuOpen) {
            event.preventDefault();
          }
        }}
        onContextMenu={(event) => {
          if (!isHome && drag.isTouchMenu(event.nativeEvent, path)) {
            event.preventBaseUIHandler();
            event.preventDefault();
          } else {
            setMenuAnchor(undefined);
            setMenuOpener(undefined);
          }
        }}
        onMouseDown={(event) => {
          if (event.button === 1) {
            event.preventDefault();
          }
        }}
        onAuxClick={(event) => {
          if (event.button === 1 && !isHome && config.layout.isMiddleClickCloseEnabled) {
            event.preventDefault();
            void closeTabs(path, "one");
          }
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none invisible absolute size-0 overflow-hidden"
        >
          <span ref={measureRef} className="inline-block w-max whitespace-nowrap">
            {title}
          </span>
        </span>
        <div className="page-tab-body flex size-full overflow-hidden rounded-[inherit]">
          <Tooltip
            open={isTooltipOpen && !isDragActive && !isMenuOpen && isPresent}
            onOpenChange={setIsTooltipOpen}
          >
            <TooltipTrigger
              ref={activateRef}
              render={<Button type="button" />}
              className="page-tab-activate"
              data-tab-activate=""
              aria-current={isActive ? "page" : undefined}
              aria-label={title}
              onClick={() => {
                void activateTab(path);
              }}
            >
              {isHome && <RiHome4Line aria-hidden="true" className="size-4 shrink-0" />}
              {hasDraft && <span aria-hidden="true" className="page-tab-draft" data-tab-draft="" />}
              <span className="grid min-w-0 flex-1" aria-hidden="true">
                <AnimatePresence initial={false}>
                  <motion.span
                    key={title}
                    className="col-start-1 row-start-1 truncate"
                    layout="position"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: isReducedMotion ? 0 : TAB_TITLE_DURATION_S }}
                  >
                    {title}
                  </motion.span>
                </AnimatePresence>
              </span>
            </TooltipTrigger>
            <TooltipContent className="motion-reduce:animate-none">{title}</TooltipContent>
          </Tooltip>
          {!isHome && (
            <Button
              ref={closeRef}
              type="button"
              className="page-tab-close"
              data-tab-close=""
              disabled={isBusy}
              aria-label={t("tabs.closeTab", { title })}
              onClick={() => {
                void closeTabs(path, "one");
              }}
            >
              <RiCloseLine aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>
      </ContextMenuTrigger>
      <TabMenu tab={tab} anchor={menuAnchor} opener={menuOpener} />
    </ContextMenu>
  );
}
