import { RiArrowDownSLine, RiCloseLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { animate } from "motion/mini";
import { spring } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { TenonMark } from "#/components/brand/tenon-mark/tenon-mark.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { SheetClose } from "#/components/ui/sheet.tsx";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "#/components/ui/sidebar.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import type { NavItem, NavSection } from "#/lib/utils/navigation.util.ts";

import { NavigationRail } from "./components/navigation-rail/navigation-rail.tsx";
import { useAppFrame } from "./hooks/use-app-frame.ts";
import { NavMenuItems } from "./nav-menu-items.tsx";

// Rows of at least 40px (44px on touch) that grow when a name wraps, centred 40px squares in the
// icon rail. The label stays in the accessibility tree when the rail hides it, so the item keeps its
// name. Paddings here and below allow for the panel's 1px transparent border, which forced-colors
// mode draws.
const ITEM_CLASS = cn(
  // Row geometry and keyboard focus.
  "h-auto min-h-10 gap-3 overflow-visible rounded-lg px-3.5 py-2 focus-visible:ring-ring",
  // Current-page type and icon colours.
  "current:font-semibold [&_svg]:text-muted-foreground current:[&_svg]:text-foreground",
  // Reduced motion and expanded touch targets.
  "motion-reduce:transition-none pointer-coarse:min-h-11",
  // Centred rail targets override the generated sidebar button's important dimensions.
  "icon-rail:mx-auto icon-rail:size-10! icon-rail:p-3!",
  // Coarse pointers keep the rail's larger target and matching icon padding.
  "pointer-coarse:icon-rail:size-11! pointer-coarse:icon-rail:p-3.5!",
);
// A name stays on one line for a fine pointer, cut off with a tooltip, and wraps in full on touch
// screens, except in the icon rail. The `!` overrides the sidebar buttons' own last-span truncation.
const LABEL_CLASS = cn(
  // Fine-pointer labels stay on one line while their opacity follows rail transitions.
  "relative z-1 min-w-0 flex-1 truncate transition-opacity duration-200 motion-reduce:transition-none",
  // Expanded touch labels wrap in full.
  "pointer-coarse:wrap-break-word pointer-coarse:whitespace-normal!",
  // Hidden rail labels retain their accessible name and never wrap.
  "icon-rail:whitespace-nowrap! icon-rail:opacity-0",
);
// Sub-item rows of at least 36px (44px on touch), with the same naming rule. Full width, so a
// parent button, left-aligned like a link, puts its arrow at the right edge.
const SUB_ITEM_CLASS = cn(
  // Full-width nested links and disclosures share geometry and focus.
  "relative h-auto min-h-9 w-full overflow-visible rounded-lg px-3 py-2 text-start ring-ring focus-visible:ring-2",
  // Current-page type, neutral icons and touch targets.
  "pointer-coarse:min-h-11 current:font-semibold [&>svg]:text-muted-foreground",
);
const SUB_LABEL_CLASS = cn(
  // Fine-pointer names truncate inside the available row width.
  "relative z-1 min-w-0 flex-1 truncate",
  // Touch names wrap beyond the generated last-span truncation.
  "pointer-coarse:wrap-break-word pointer-coarse:whitespace-normal!",
);

// The route-driven menu in shadcn's floating sidebar: a drawer below 768px, an icon rail when
// collapsed. The current item is marked by matched route, so a detail page under a menu route
// keeps that item current.
export function AppSidebar() {
  const { t } = useTranslation(["common"]);
  const frame = useAppFrame();
  const sections = frame.isMobile ? frame.sections : frame.projection.sideSections;
  const matchedIds = frame.matchedIds;
  if (!frame.isMobile && !frame.projection.hasSide) {
    return null;
  }
  return (
    // The desktop panel starts below the full-width header, which carries the brand.
    <Sidebar
      variant="floating"
      collapsible="icon"
      mobileTitle={t("navigation.main")}
      appearanceRegion={frame.sideRegion}
      className="top-(--app-header-bottom) h-auto"
    >
      <DrawerHeader />
      {/* While the panel widens from the icon rail, the menu keeps its open width and the panel
          clips it, so names that wrap on touch screens do not reflow through the animation. The
          width is the panel's, less its float gaps and 1px borders; the drawer below 768px has
          no rail and a narrower panel on small phones, so it keeps its own width. */}
      <SidebarContent className="overflow-x-hidden">
        <nav
          aria-label={t("navigation.main")}
          className={cn(
            // Expanded menu spacing, including the panel's transparent border.
            "flex flex-col gap-5 px-2.75 pt-3 pb-4",
            // Desktop labels keep their final width throughout the expansion animation.
            "md:min-w-[calc(var(--sidebar-width)-2*var(--float-gap)-2px)]",
            // The collapsed rail releases that width and tightens section spacing.
            "icon-rail:min-w-0 icon-rail:gap-2.5 icon-rail:px-0",
          )}
        >
          {!frame.isMobile && frame.projection.railEntries.length > 0 ? (
            <NavigationRail />
          ) : (
            <SideTree sections={sections} matchedIds={matchedIds} />
          )}
        </nav>
      </SidebarContent>
    </Sidebar>
  );
}

type SideTreeProps = {
  sections: readonly NavSection[];
  matchedIds: readonly string[];
  isFullTree?: boolean;
};

export function SideTree({ sections, matchedIds, isFullTree = false }: SideTreeProps) {
  const { t } = useTranslation(["common"]);
  return (
    <>
      {sections.map((section) => (
        <SidebarGroup
          key={section.id}
          className={cn(
            // The enclosing nav owns expanded group padding.
            "p-0",
            // Rail groups use separators after the first section.
            "icon-rail:not-first:border-t icon-rail:not-first:pt-2.5",
          )}
        >
          {section.title && (
            <SidebarGroupLabel
              className={cn(
                // Expanded group headings reserve one quiet label row.
                "relative z-1 h-6.5 px-2.5 text-muted-foreground",
                // Remove that row from the collapsed rail's flow.
                "icon-rail:-mt-6.5",
              )}
            >
              {t(section.title)}
            </SidebarGroupLabel>
          )}
          <SidebarMenu className="gap-0.5">
            {section.items.map((item) =>
              item.children.length > 0 ? (
                <NavParentItem
                  key={item.id}
                  item={item}
                  matchedIds={matchedIds}
                  isFullTree={isFullTree}
                />
              ) : (
                <NavLinkItem key={item.id} item={item} isCurrent={matchedIds.includes(item.id)} />
              ),
            )}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  );
}

// The modal drawer covers the header, so its first row repeats the brand beside Close. Only this
// row follows the drawer state; collapsing the desktop sidebar does not re-render the menu.
function DrawerHeader() {
  const { t } = useTranslation(["common"]);
  const { isMobile } = useSidebar();
  if (!isMobile) {
    return null;
  }
  return (
    <div className="flex h-14 shrink-0 items-center justify-between gap-2 pr-2 pl-4.75">
      <span className="flex min-w-0 items-center gap-2.5">
        <TenonMark className="size-6 shrink-0 text-brand" />
        <span className="truncate text-base font-semibold tracking-tight">{t("brand.name")}</span>
      </span>
      <SheetClose
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("navigation.closeMenu")}
            className="size-11"
          />
        }
      >
        <RiCloseLine aria-hidden="true" className="size-4.5" />
      </SheetClose>
    </div>
  );
}

type NavLinkItemProps = { item: NavItem; isCurrent: boolean };

// A top-level page link; the rail shows its name in a tooltip on hover and keyboard focus.
function NavLinkItem({ item, isCurrent }: NavLinkItemProps) {
  const { t } = useTranslation(["common"]);
  const { setOpenMobile } = useSidebar();
  const frame = useAppFrame();
  const labelRef = useRef<HTMLSpanElement>(null);
  const title = t(item.title);
  return (
    <SidebarMenuItem>
      <NavLabelTooltip title={title} labelRef={labelRef}>
        <SidebarMenuButton
          aria-current={isCurrent ? "page" : undefined}
          className={ITEM_CLASS}
          render={
            <TooltipTrigger
              render={
                <Link
                  to={item.to}
                  activeOptions={{ exact: true }}
                  onClick={() => {
                    setOpenMobile(false);
                    frame.closeFloating();
                  }}
                />
              }
            />
          }
        >
          {isCurrent && <CurrentMarker />}
          <item.icon aria-hidden="true" className="relative z-1" />
          <span ref={labelRef} className={LABEL_CLASS}>
            {title}
          </span>
        </SidebarMenuButton>
      </NavLabelTooltip>
    </SidebarMenuItem>
  );
}

type NavParentItemProps = { item: NavItem; matchedIds: readonly string[]; isFullTree?: boolean };

// A top-level item with sub-items: a disclosure in the expanded sidebar and drawer, a menu that
// opens to the right on hover or activation in the icon rail, with deeper parents as submenus.
// It carries the current marker while the current page is out of view inside it.
function NavParentItem({ item, matchedIds, isFullTree = false }: NavParentItemProps) {
  const { t } = useTranslation(["common"]);
  const { state, isMobile } = useSidebar();
  const frame = useAppFrame();
  const labelRef = useRef<HTMLSpanElement>(null);
  // A parent's route is an ancestor of every page under it.
  const hasCurrent = matchedIds.includes(item.id);
  const [isOpen, setIsOpen] = useParentDisclosure(hasCurrent);
  const title = t(item.title);

  if (state === "collapsed" && !isMobile && !isFullTree) {
    return (
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger openOnHover render={<SidebarMenuButton className={ITEM_CLASS} />}>
            {hasCurrent && <CurrentMarker />}
            <item.icon aria-hidden="true" className="relative z-1" />
            <span className={LABEL_CLASS}>{title}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="right"
            align="start"
            sideOffset={8}
            className={cn("w-auto min-w-44", frame.sideRegion === "dark" && "dark")}
            data-appearance-region={frame.sideRegion}
            style={{ colorScheme: frame.sideRegion }}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>{title}</DropdownMenuLabel>
              <NavMenuItems
                items={item.children}
                matchedIds={matchedIds}
                region={frame.sideRegion}
              />
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <NavLabelTooltip title={title} labelRef={labelRef}>
        <SidebarMenuButton
          type="button"
          aria-expanded={isOpen}
          className={ITEM_CLASS}
          onClick={() => setIsOpen(!isOpen)}
          render={<TooltipTrigger />}
        >
          {hasCurrent && !isOpen && <CurrentMarker />}
          <item.icon aria-hidden="true" className="relative z-1" />
          <span ref={labelRef} className={LABEL_CLASS}>
            {title}
          </span>
          <NavChevron isOpen={isOpen} />
        </SidebarMenuButton>
      </NavLabelTooltip>
      {isOpen && <NavSubList items={item.children} matchedIds={matchedIds} depth={2} />}
    </SidebarMenuItem>
  );
}

type NavSubListProps = { items: readonly NavItem[]; matchedIds: readonly string[]; depth: number };

// Sub-items below an open parent in the expanded sidebar and the drawer. The second level keeps the
// geometry of a single submenu, its text in line with the items' names; each deeper level moves its
// guide line and text 12px further in, beside the guide lines of the levels above.
function NavSubList({ items, matchedIds, depth }: NavSubListProps) {
  return (
    <SidebarMenuSub
      className={cn(
        "mx-0 gap-0.5 py-0.5 pr-0 pl-2",
        depth === 2 ? "ml-5" : "ml-0.75 translate-x-0",
      )}
    >
      {items.map((item) =>
        item.children.length > 0 ? (
          <NavSubParentItem key={item.id} item={item} matchedIds={matchedIds} depth={depth} />
        ) : (
          <NavSubLinkItem key={item.id} item={item} isCurrent={matchedIds.includes(item.id)} />
        ),
      )}
    </SidebarMenuSub>
  );
}

type NavSubLinkItemProps = { item: NavItem; isCurrent: boolean };

// A page below a parent; choosing it closes the drawer.
function NavSubLinkItem({ item, isCurrent }: NavSubLinkItemProps) {
  const { t } = useTranslation(["common"]);
  const { setOpenMobile } = useSidebar();
  const frame = useAppFrame();
  const labelRef = useRef<HTMLSpanElement>(null);
  const title = t(item.title);
  return (
    <SidebarMenuSubItem>
      <NavLabelTooltip title={title} labelRef={labelRef}>
        <SidebarMenuSubButton
          aria-current={isCurrent ? "page" : undefined}
          className={SUB_ITEM_CLASS}
          render={
            <TooltipTrigger
              render={
                <Link
                  to={item.to}
                  activeOptions={{ exact: true }}
                  onClick={() => {
                    setOpenMobile(false);
                    frame.closeFloating();
                  }}
                />
              }
            />
          }
        >
          {isCurrent && <CurrentMarker />}
          <span ref={labelRef} className={SUB_LABEL_CLASS}>
            {title}
          </span>
        </SidebarMenuSubButton>
      </NavLabelTooltip>
    </SidebarMenuSubItem>
  );
}

type NavSubParentItemProps = { item: NavItem; matchedIds: readonly string[]; depth: number };

// A parent below another parent: a disclosure for the next level, carrying the current marker
// while the current page is out of view inside it.
function NavSubParentItem({ item, matchedIds, depth }: NavSubParentItemProps) {
  const { t } = useTranslation(["common"]);
  const labelRef = useRef<HTMLSpanElement>(null);
  const hasCurrent = matchedIds.includes(item.id);
  const [isOpen, setIsOpen] = useParentDisclosure(hasCurrent);
  const title = t(item.title);
  return (
    <SidebarMenuSubItem>
      <NavLabelTooltip title={title} labelRef={labelRef}>
        <SidebarMenuSubButton
          type="button"
          aria-expanded={isOpen}
          className={SUB_ITEM_CLASS}
          onClick={() => setIsOpen(!isOpen)}
          render={<TooltipTrigger />}
        >
          {hasCurrent && !isOpen && <CurrentMarker />}
          <span ref={labelRef} className={SUB_LABEL_CLASS}>
            {title}
          </span>
          <NavChevron isOpen={isOpen} />
        </SidebarMenuSubButton>
      </NavLabelTooltip>
      {isOpen && <NavSubList items={item.children} matchedIds={matchedIds} depth={depth + 1} />}
    </SidebarMenuSubItem>
  );
}

// A parent starts open while the current page is inside it and opens again whenever navigation
// moves into it; leaving never closes it, and nothing is remembered across reloads.
function useParentDisclosure(hasCurrent: boolean) {
  const [isOpen, setIsOpen] = useState(hasCurrent);
  const [hasCurrentBefore, setHasCurrentBefore] = useState(hasCurrent);
  if (hasCurrentBefore !== hasCurrent) {
    setHasCurrentBefore(hasCurrent);
    if (hasCurrent) {
      setIsOpen(true);
    }
  }
  return [isOpen, setIsOpen] as const;
}

type NavLabelTooltipProps = {
  title: string;
  labelRef: RefObject<HTMLSpanElement | null>;
  children: ReactNode;
};

// Names a row in a tooltip on hover and keyboard focus where its label cannot: always in the icon
// rail, elsewhere only while the label is cut off, which a wrapping label on a touch screen never
// is. The row renders the `TooltipTrigger` itself.
function NavLabelTooltip({ title, labelRef, children }: NavLabelTooltipProps) {
  const { state, isMobile } = useSidebar();
  const frame = useAppFrame();
  const [isOpen, setIsOpen] = useState(false);
  const isRail = state === "collapsed" && !isMobile;
  return (
    <Tooltip
      open={isOpen}
      onOpenChange={(open) => {
        const label = labelRef.current;
        setIsOpen(open && (isRail || (!!label && label.scrollWidth > label.clientWidth)));
      }}
    >
      {children}
      <TooltipContent
        side="right"
        align="center"
        data-appearance-region={frame.sideRegion}
        className={frame.sideRegion === "dark" ? "dark" : undefined}
        style={{ colorScheme: frame.sideRegion }}
      >
        {title}
      </TooltipContent>
    </Tooltip>
  );
}

type NavChevronProps = { isOpen: boolean };

// A disclosure's arrow, turned up while its parent is open.
function NavChevron({ isOpen }: NavChevronProps) {
  return (
    <RiArrowDownSLine
      aria-hidden="true"
      className={cn(
        "relative z-1 transition-transform duration-200 motion-reduce:transition-none",
        isOpen && "rotate-180",
      )}
    />
  );
}

// Where the marker leaving this commit sat, for the marker that replaces it.
let leavingMarkerRect: DOMRect | undefined;

function slideMarker(marker: HTMLElement, from: DOMRect, to: DOMRect) {
  const offset = `translate(${from.left - to.left}px, ${from.top - to.top}px)`;
  const scale = `scale(${from.width / to.width}, ${from.height / to.height})`;
  return animate(
    marker,
    { transform: [`${offset} ${scale}`, "none"] },
    { type: spring, stiffness: 520, damping: 42 },
  );
}

// The current item's neutral fill with a short brand bar. It slides from the marker it replaces as a
// native animation, which starts on its first presented frame and keeps running through the page's
// renders; a main-thread layout animation spends that time unseen and jumps most of a long distance.
// Row content and group labels stay at z-1, so the fill passes beneath the names on its way.
// Forced-colors mode drops both fills, so the bar keeps the system highlight colour there.
function CurrentMarker() {
  const markerRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const marker = markerRef.current;
    if (!marker) {
      return;
    }
    const from = leavingMarkerRect;
    const animation =
      from && !matchMedia(REDUCED_MOTION_QUERY).matches
        ? slideMarker(marker, from, marker.getBoundingClientRect())
        : undefined;
    return () => {
      leavingMarkerRect = marker.getBoundingClientRect();
      animation?.cancel();
      // A marker mounted by a later commit has nothing to continue from.
      queueMicrotask(() => {
        leavingMarkerRect = undefined;
      });
    };
  }, []);
  return (
    <span
      ref={markerRef}
      aria-hidden="true"
      className={cn(
        // The neutral fill follows the complete row; its slide scales from this corner.
        "absolute inset-0 origin-top-left rounded-lg bg-muted",
        // A short leading bar supplies the selection's visible edge.
        "before:absolute before:top-1/2 before:left-1.25 before:h-4 before:w-0.75 before:-translate-y-1/2 before:rounded-full",
        // Preserve the bar when forced colours remove ordinary background fills.
        "before:bg-brand before:forced-color-adjust-none forced-colors:before:bg-[Highlight]",
        // Centre the bar against the rail's compact row padding.
        "icon-rail:before:left-0.5",
      )}
    />
  );
}
