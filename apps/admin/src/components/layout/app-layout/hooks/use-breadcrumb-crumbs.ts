import { useMatches } from "@tanstack/react-router";

import { findNavItem } from "#/lib/utils/navigation.util.ts";

import { useNavSections } from "./use-nav-sections.ts";

// The breadcrumb's crumbs: the matched routes that declare a `staticData.title`, from the outermost
// to the page. A layout and its index page share one address, so they make one crumb: the page's,
// under the layout's menu item. Before the page, a crumb whose menu item has visible sub-items is a
// menu parent, which has no page of its own; any other crumb links to its page.
export function useBreadcrumbCrumbs() {
  const sections = useNavSections();
  const titled = useMatches({
    select: (entries) =>
      entries.flatMap(({ id, routeId, pathname, staticData }) =>
        staticData.title
          ? [{ id, routeId, pathname, title: staticData.title, nav: staticData.nav }]
          : [],
      ),
  });
  const matches = titled.reduce<typeof titled>((crumbs, match) => {
    const previous = crumbs.at(-1);
    // An index route's pathname ends with a slash.
    if (previous?.pathname === match.pathname.replace(/\/$/, "")) {
      crumbs.splice(-1, 1, { ...match, nav: match.nav ?? previous.nav });
    } else {
      crumbs.push(match);
    }
    return crumbs;
  }, []);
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
