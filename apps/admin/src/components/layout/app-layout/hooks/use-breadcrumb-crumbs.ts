import { useMatches } from "@tanstack/react-router";

import { findNavItem } from "#/lib/utils/navigation.util.ts";

import { useNavigation } from "./use-navigation.ts";

// The breadcrumb's crumbs: the matched routes that declare a `staticData.title`, from the outermost
// to the page. Before the page, a crumb whose menu item has visible sub-items is a menu parent,
// which has no page of its own; any other crumb links to its page.
export function useBreadcrumbCrumbs() {
  const sections = useNavigation();
  const matches = useMatches({
    select: (entries) =>
      entries.flatMap(({ id, routeId, pathname, staticData }) =>
        staticData.title
          ? [{ id, routeId, pathname, title: staticData.title, nav: staticData.nav }]
          : [],
      ),
  });
  return matches.map((match, index) => {
    const isPage = index === matches.length - 1;
    const menuItem = isPage ? undefined : findNavItem(sections, match.routeId);
    return {
      ...match,
      isPage,
      menuParent: menuItem && menuItem.children.length > 0 ? menuItem : undefined,
    };
  });
}

// The page the breadcrumb links last before the current one, as a way back from it; none when
// every crumb above the page is a menu parent.
export function useParentPage() {
  const parent = useBreadcrumbCrumbs().findLast((crumb) => !crumb.isPage && !crumb.menuParent);
  return parent && { pathname: parent.pathname, title: parent.title };
}
