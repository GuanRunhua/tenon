import { RiArrowDownSLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { isNavigationEntryCurrent } from "#/lib/utils/navigation-projection.util.ts";
import type { NavigationEntry } from "#/lib/utils/navigation-projection.util.ts";

import { useAppFrame } from "../../hooks/use-app-frame.ts";
import { NavMenuItems } from "../../nav-menu-items.tsx";

export function HeaderNavigation() {
  const { t } = useTranslation(["common"]);
  const frame = useAppFrame();
  const entries = frame.projection.headerEntries;
  const navRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const focusedId = useRef<string | undefined>(undefined);
  const focusToRestore = useRef<string | undefined>(undefined);
  const previousCount = useRef(entries.length);
  const [visibleCount, setVisibleCount] = useState(entries.length);
  const [moreWidth, setMoreWidth] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const isBrowse =
    frame.layout.navigationMode === "top-hybrid-header-first" ||
    frame.layout.navigationMode === "vertical-hybrid-header-first";
  useLayoutEffect(() => {
    const nav = navRef.current;
    const probe = measureRef.current;
    if (!nav || !probe) {
      return;
    }
    function measure() {
      if (!nav || !probe) {
        return;
      }
      const available = nav.getBoundingClientRect().width;
      if (!available) {
        return;
      }
      const widths = Array.from(probe.querySelectorAll<HTMLElement>("[data-nav-probe]")).map(
        (element) => element.getBoundingClientRect().width,
      );
      const measuredMoreWidth =
        probe.querySelector<HTMLElement>("[data-more-probe]")?.getBoundingClientRect().width ?? 0;
      setMoreWidth((before) => (before === measuredMoreWidth ? before : measuredMoreWidth));
      const gap = Number.parseFloat(getComputedStyle(nav).columnGap) || 0;
      const total = widths.reduce((sum, width) => sum + width + gap, -gap);
      let count = widths.length;
      if (total > available) {
        let used = measuredMoreWidth;
        count = 0;
        for (const width of widths) {
          if (used + width + gap > available) {
            break;
          }
          used += width + gap;
          count++;
        }
      }
      setVisibleCount((before) => (before === count ? before : count));
      if (
        count !== previousCount.current &&
        document.activeElement?.closest("[data-header-menu]")
      ) {
        const element = document.activeElement.closest<HTMLElement>(
          "[data-nav-entry], [data-header-entry]",
        );
        focusToRestore.current =
          element?.dataset.navEntry ??
          element?.dataset.headerEntry ??
          focusedId.current ??
          entries[previousCount.current]?.id;
      }
      previousCount.current = count;
      if (count === widths.length) {
        setMoreOpen(false);
      }
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(probe);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [
    entries,
    t,
    frame.config.tokens.typography.fontFamily,
    frame.config.tokens.typography.rootFontSizePx,
  ]);
  const visible = entries.slice(0, visibleCount);
  const overflow = useMemo(() => entries.slice(visibleCount), [entries, visibleCount]);
  useLayoutEffect(() => {
    const id = focusToRestore.current;
    focusToRestore.current = undefined;
    if (!id) {
      return;
    }
    const target = overflow.some((entry) => entry.id === id)
      ? moreRef.current
      : Array.from(navRef.current?.querySelectorAll<HTMLElement>("[data-nav-entry]") ?? []).find(
          (element) => element.dataset.navEntry === id,
        );
    target?.focus({ preventScroll: true });
  }, [visibleCount, overflow]);
  function label(entry: NavigationEntry, hasArrow = true) {
    return (
      <>
        <entry.icon aria-hidden="true" className="size-4 shrink-0" />
        <span>{t(entry.title)}</span>
        {hasArrow && entry.children.length > 0 && (
          <RiArrowDownSLine aria-hidden="true" className="size-3.5" />
        )}
      </>
    );
  }
  function entryProps(entry: NavigationEntry) {
    return {
      "data-nav-entry": entry.id,
      "data-current-trail": isNavigationEntryCurrent(entry, frame.matchedIds) || undefined,
      "aria-current": isNavigationEntryCurrent(entry, frame.matchedIds) ? true : undefined,
      className: "app-top-entry",
      onFocus: () => {
        focusedId.current = entry.id;
      },
    };
  }
  function renderEntry(entry: NavigationEntry) {
    if (!entry.children.length) {
      return (
        <Link
          key={entry.id}
          to={entry.to ?? "/"}
          {...entryProps(entry)}
          activeOptions={{ exact: true }}
          aria-current={isNavigationEntryCurrent(entry, frame.matchedIds) ? "page" : undefined}
        >
          {label(entry)}
        </Link>
      );
    }
    if (isBrowse) {
      return (
        <button
          key={entry.id}
          type="button"
          {...entryProps(entry)}
          aria-pressed={frame.projection.selectedPrimaryId === entry.id}
          onClick={(event) => frame.browseEntry(entry, event.currentTarget)}
        >
          {label(entry)}
        </button>
      );
    }
    return (
      <DropdownMenu key={entry.id}>
        <DropdownMenuTrigger {...entryProps(entry)}>{label(entry)}</DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-auto min-w-44"
          data-header-menu=""
          data-header-entry={entry.id}
        >
          <NavMenuItems
            items={entry.children}
            matchedIds={frame.matchedIds}
            headerEntryId={entry.id}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <nav
      ref={navRef}
      className="relative flex min-w-0 flex-1 items-center gap-0.5"
      data-header-menu=""
      aria-label={t("navigation.main")}
      style={overflow.length ? { minWidth: moreWidth } : undefined}
    >
      <div
        ref={measureRef}
        className="pointer-events-none invisible absolute flex w-max"
        aria-hidden="true"
        inert
      >
        {entries.map((entry) => (
          <span
            key={entry.id}
            className="app-top-entry"
            data-nav-probe=""
            data-current-trail={isNavigationEntryCurrent(entry, frame.matchedIds) || undefined}
          >
            {label(entry)}
          </span>
        ))}
        <span
          className="app-top-entry"
          data-more-probe=""
          data-current-trail={
            overflow.some((entry) => isNavigationEntryCurrent(entry, frame.matchedIds)) || undefined
          }
        >
          {t("navigation.more")}
          <RiArrowDownSLine aria-hidden="true" className="size-3.5" />
        </span>
      </div>
      {visible.map(renderEntry)}
      {overflow.length > 0 && (
        <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
          <DropdownMenuTrigger
            ref={moreRef}
            className="app-top-entry"
            aria-current={
              overflow.some((entry) => isNavigationEntryCurrent(entry, frame.matchedIds)) ||
              undefined
            }
            data-current-trail={
              overflow.some((entry) => isNavigationEntryCurrent(entry, frame.matchedIds)) ||
              undefined
            }
          >
            {t("navigation.more")}
            <RiArrowDownSLine aria-hidden="true" className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-auto min-w-44" data-header-menu="">
            {overflow.map((entry) =>
              entry.children.length && !isBrowse ? (
                <DropdownMenuSub key={entry.id}>
                  <DropdownMenuSubTrigger
                    data-nav-entry={entry.id}
                    onFocus={() => {
                      focusedId.current = entry.id;
                    }}
                    data-current-trail={
                      isNavigationEntryCurrent(entry, frame.matchedIds) || undefined
                    }
                  >
                    {label(entry, false)}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent data-header-menu="" data-header-entry={entry.id}>
                    <NavMenuItems
                      items={entry.children}
                      matchedIds={frame.matchedIds}
                      headerEntryId={entry.id}
                    />
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : (
                <DropdownMenuItem
                  key={entry.id}
                  {...entryProps(entry)}
                  render={
                    entry.children.length ? undefined : (
                      <Link to={entry.to ?? "/"} activeOptions={{ exact: true }} />
                    )
                  }
                  onClick={(event) => {
                    if (entry.children.length) {
                      frame.browseEntry(entry, moreRef.current ?? event.currentTarget);
                    }
                  }}
                >
                  {label(entry)}
                </DropdownMenuItem>
              ),
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );
}
