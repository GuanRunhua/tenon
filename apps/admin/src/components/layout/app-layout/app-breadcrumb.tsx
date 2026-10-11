import { RiArrowDownSLine } from "@remixicon/react";
import { Link, useMatches } from "@tanstack/react-router";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "#/components/ui/breadcrumb.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { useActivePagePath, usePageTabs } from "#/hooks/use-page-tabs.ts";
import { NAV_GROUPS } from "#/lib/constants/navigation.constants.ts";
import { findNavItem } from "#/lib/utils/navigation.util.ts";
import type { NavItem } from "#/lib/utils/navigation.util.ts";

import { useAppFrame } from "./hooks/use-app-frame.ts";
import { useNavigation } from "./hooks/use-navigation.ts";
import { NavMenuItems } from "./nav-menu-items.tsx";

// Names the matched routes that declare a `staticData.title`, from the outermost to the page, with
// the menu group first when the outermost route belongs to a titled group. A menu parent opens its
// visible sub-items instead of linking, since it has no page; the page uses the entity name it
// reported, as its tab does. Below 768px the header hides it with the brand in its place, and the
// page heading names the page.
export function AppBreadcrumb() {
  const { t } = useTranslation(["common"]);
  const { layout } = useAppFrame();
  const activePath = useActivePagePath();
  const entityTitle = usePageTabs((state) => state.titles[activePath]);
  const sections = useNavigation();
  const crumbs = useMatches({
    select: (matches) =>
      matches.flatMap(({ id, routeId, pathname, staticData }) =>
        staticData.title
          ? [{ id, routeId, pathname, title: staticData.title, nav: staticData.nav }]
          : [],
      ),
  });
  // Menu routes always have a title, so these include every matched menu item.
  const matchedIds: readonly string[] = crumbs.map((crumb) => crumb.routeId);
  const group = NAV_GROUPS.find(({ id }) => id === crumbs[0]?.nav?.group);
  const groupTitle = group && "title" in group ? group.title : undefined;
  const GroupIcon = group && "icon" in group ? group.icon : undefined;
  return (
    <Breadcrumb aria-label={t("navigation.breadcrumb")} className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {groupTitle && (
          <>
            <BreadcrumbItem>
              {layout.hasBreadcrumbIcons && GroupIcon && (
                <GroupIcon aria-hidden="true" className="size-4 shrink-0" />
              )}
              {t(groupTitle)}
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </>
        )}
        {crumbs.map((crumb, index) => {
          const isPage = index === crumbs.length - 1;
          const menuItem = isPage ? undefined : findNavItem(sections, crumb.routeId);
          const parentItem = menuItem && menuItem.children.length > 0 ? menuItem : undefined;
          const Icon = layout.hasBreadcrumbIcons ? crumb.nav?.icon : undefined;
          return (
            <Fragment key={crumb.id}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem className="min-w-0">
                {isPage && (
                  <BreadcrumbPage className="flex min-w-0 items-center gap-1.5 font-medium">
                    {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
                    <span className="truncate">
                      {(crumb.pathname === activePath && entityTitle) || t(crumb.title)}
                    </span>
                  </BreadcrumbPage>
                )}
                {parentItem && (
                  <ParentCrumb
                    item={parentItem}
                    matchedIds={matchedIds}
                    hasIcon={layout.hasBreadcrumbIcons}
                  />
                )}
                {!isPage && !parentItem && (
                  <BreadcrumbLink
                    className="truncate rounded-sm ring-ring outline-none focus-visible:ring-2 pointer-coarse:py-3"
                    // Exact, so an ancestor page's link is not marked as the current page.
                    render={<Link to={crumb.pathname} activeOptions={{ exact: true }} />}
                  >
                    {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
                    {t(crumb.title)}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

type ParentCrumbProps = { item: NavItem; matchedIds: readonly string[]; hasIcon: boolean };

// A menu parent's crumb: a menu of its visible sub-items that opens on hover, click or the keyboard,
// with deeper parents as submenus and the current page marked.
function ParentCrumb({ item, matchedIds, hasIcon }: ParentCrumbProps) {
  const { t } = useTranslation(["common"]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        openOnHover
        className="flex min-w-0 items-center gap-0.5 rounded-sm ring-ring transition-colors outline-none hover:text-foreground focus-visible:ring-2 data-popup-open:text-foreground pointer-coarse:py-3"
      >
        {hasIcon && <item.icon aria-hidden="true" className="size-4 shrink-0" />}
        <span className="truncate">{t(item.title)}</span>
        <RiArrowDownSLine aria-hidden="true" className="size-3.5 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto min-w-44">
        <NavMenuItems items={item.children} matchedIds={matchedIds} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
