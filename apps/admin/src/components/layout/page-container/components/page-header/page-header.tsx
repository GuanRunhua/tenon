import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

import { ContentBreadcrumb } from "#/components/layout/content-breadcrumb/content-breadcrumb.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { TabsList, TabsTrigger } from "#/components/ui/tabs.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useOptionalPageTabsStore } from "#/hooks/use-page-tabs.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

import type { SectionTabs } from "../../types/page-container.types.ts";
import { TabTitleReport } from "./components/tab-title-report/tab-title-report.tsx";
import { useStickyHeader } from "./hooks/use-sticky-header.ts";

// Narrow or short screens keep the header in the page flow, so zoomed text keeps its room.
const STICKY_HEADER_QUERY = "(min-width: 768px) and (min-height: 720px)";

type PageHeaderProps = {
  title: string;
  tags?: ReactNode;
  description?: string;
  actions?: ReactNode;
  sticky?: boolean;
  tabs?: SectionTabs;
};

// A page's title row, which also names the document, so a page states its title once. The app
// layout focuses the heading after each navigation for screen readers; it shows no focus ring
// because it is not an action. Navigation modes that place the breadcrumb in the content area put
// it above the title row. A sticky header pins the title row and the section tabs as two layers
// positioned against the page container, so its in-flow height never changes; the breadcrumb
// above them and the description between them scroll under the title row.
export function PageHeader({
  title,
  tags,
  description,
  actions,
  sticky = false,
  tabs,
}: PageHeaderProps) {
  // Outside the signed-in layout there are no tabs to name and no breadcrumb.
  const store = useOptionalPageTabsStore();
  const isSticky = useMediaQuery(STICKY_HEADER_QUERY) && sticky;
  const header = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const titleRow = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const tabScroller = useRef<HTMLDivElement>(null);
  const isStuck = useStickyHeader(isSticky, { header, sentinel, titleRow, below });
  const sectionValue = tabs?.value;
  // Business names can contain Chinese even when the interface language is English.
  const hasHanTitle = /\p{Script=Han}/u.test(title);
  // Reveal the active tab horizontally, leaving page scroll and keyboard focus with their owners.
  useLayoutEffect(() => {
    const scroller = tabScroller.current;
    const list = scroller?.querySelector<HTMLElement>('[role="tablist"]');
    const selected = list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (sectionValue === undefined || !scroller || !list || !selected) {
      return undefined;
    }
    const reveal = () => {
      if (scroller.clientWidth === 0) {
        return;
      }
      // The row's scroll padding, as wide as its edge fades, keeps the revealed tab clear of them.
      const style = getComputedStyle(scroller);
      const bounds = scroller.getBoundingClientRect();
      const tabBounds = selected.getBoundingClientRect();
      const start = bounds.left + scroller.clientLeft;
      const left = start + (Number.parseFloat(style.scrollPaddingLeft) || 0);
      const right =
        start + scroller.clientWidth - (Number.parseFloat(style.scrollPaddingRight) || 0);
      if (tabBounds.left < left) {
        scroller.scrollLeft += tabBounds.left - left;
      } else if (tabBounds.right > right) {
        scroller.scrollLeft += Math.min(tabBounds.right - right, tabBounds.left - left);
      }
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(scroller);
    observer.observe(list);
    observer.observe(selected);
    reveal();
    return () => observer.disconnect();
  }, [sectionValue]);
  const descriptionText = description && (
    <p className="mt-1 max-w-prose text-muted-foreground">{description}</p>
  );
  const heading = (
    <h1
      data-heading-han={hasHanTitle || undefined}
      tabIndex={-1}
      className={cn(
        "page-heading text-2xl font-semibold text-balance outline-none",
        hasHanTitle ? "tracking-normal" : "tracking-tight",
      )}
    >
      {title}
    </h1>
  );
  return (
    <div ref={header} className={isSticky ? "contents" : undefined}>
      <DocumentTitle page={title} />
      {store && <TabTitleReport store={store} title={title} />}
      <ContentBreadcrumb />
      {isSticky && <div ref={sentinel} />}
      <div
        ref={titleRow}
        data-stuck={isStuck ? "" : undefined}
        className={cn(
          "flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6",
          isSticky &&
            // Below the navigation progress bar. While stuck, a cap of the page surface covers the
            // gap above the row.
            "sticky top-[calc(var(--page-sticky-top)+var(--page-sticky-gap))] z-(--tn-z-sticky) -mx-(--page-inline-gutter) bg-(--page-surface) px-(--page-inline-gutter) data-stuck:before:absolute data-stuck:before:inset-x-0 data-stuck:before:bottom-full data-stuck:before:h-(--page-sticky-gap) data-stuck:before:bg-(--page-surface)",
        )}
      >
        <div className="min-w-0 flex-1">
          {tags ? (
            // Tags sit on the title's line, centred on it, and wrap below a title that fills it.
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
              {heading}
              {tags}
            </div>
          ) : (
            heading
          )}
          {!isSticky && descriptionText}
        </div>
        {actions && <div className="flex flex-wrap gap-2 empty:hidden">{actions}</div>}
        {isSticky && !tabs && (
          // Without section tabs, a rule below the stuck row separates it from the content. While
          // stuck it also takes the pointer, so content hidden beneath it cannot be clicked.
          <div
            ref={below}
            className={cn(
              "absolute inset-x-0 top-full h-3 border-b",
              isStuck
                ? "border-border bg-(--page-surface)"
                : "pointer-events-none border-transparent",
            )}
          />
        )}
      </div>
      {isSticky && descriptionText}
      {tabs && (
        <div
          ref={below}
          className={cn(
            // The rule bleeds to the page gutters. It and the sticky surface sit outside the faded
            // scroller, so both stay solid at its edges.
            "-mx-(--page-inline-gutter) mt-4 border-b",
            isSticky &&
              "sticky top-[calc(var(--page-sticky-top)+var(--page-sticky-gap)+var(--page-title-row-height))] z-(--tn-z-sticky) bg-(--page-surface)",
          )}
        >
          <div
            ref={tabScroller}
            className={cn(
              // Tabs wider than the page scroll sideways here instead of widening the page. The row
              // hides its scrollbar and fades only an edge with hidden tabs; scroll padding as wide
              // as a fade brings a focused tab clear of it. The gutters keep room for the end tabs'
              // focus rings, and the bottom padding keeps the selected underline, which hangs just
              // below the tab list, inside the scroll area and resting on the rule.
              // shortcut: on a phone's canvas the side gutter is 0, so the scroller clips the first
              // tab's 7px start padding and focus ring; give the row its own inset if keyboard use
              // on phones matters.
              "scroll-px-10 scrollbar-none overflow-x-auto px-(--page-inline-gutter) pb-[0.5px] pointer-coarse:pb-px",
              // Without scroll-driven animations the fade would cover both ends at rest; skip it.
              "supports-[animation-timeline:scroll()]:scroll-fade-x",
            )}
          >
            {/* Labels start on the title's left edge, 20px apart: the list pulls back over the
                first tab's padding and border, and each underline spans only its label. The padding
                stays for the focus ring and the touch area; on coarse pointers tabs keep the 44px
                floor. */}
            <TabsList
              variant="line"
              aria-label={tabs.label}
              className="ml-[-7px] gap-1.5 px-0 pointer-coarse:group-data-horizontal/tabs:h-auto"
            >
              {tabs.items.map((item) => (
                <TabsTrigger
                  key={item.value}
                  value={item.value}
                  disabled={item.disabled}
                  className="group-data-horizontal/tabs:after:inset-x-1.5 pointer-coarse:min-h-11"
                  // Arrow keys can reach a tab scrolled out of the row; bring it back into view.
                  onFocus={(event) =>
                    event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })
                  }
                >
                  {item.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </div>
      )}
    </div>
  );
}
