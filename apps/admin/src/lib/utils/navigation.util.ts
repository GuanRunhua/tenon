import type { RemixiconComponentType } from "@remixicon/react";
import type { AnyRoute, StaticDataRouteOption } from "@tanstack/react-router";
import type { ParseKeys } from "i18next";

import { NAV_GROUPS } from "#/lib/constants/navigation.constants.ts";
import type { NavGroupId } from "#/lib/types/navigation.types.ts";
import { defineAbilityFor } from "@tenon/contracts/permissions";

// The route fields the menu reads, as the router's `routesById` holds them.
export type NavRoute = {
  id: string;
  fullPath: string;
  options: { staticData?: StaticDataRouteOption };
  parentRoute?: NavRoute;
};

export type NavItem = {
  id: string;
  to: string;
  title: ParseKeys<"common">;
  icon: RemixiconComponentType;
  children: NavItem[];
};

export type NavSection = { id: NavGroupId; title?: ParseKeys<"common">; items: NavItem[] };

// Builds the sidebar from the routes' `staticData.nav`: groups in `NAV_GROUPS` order, items and
// sub-items by `order` at every depth, groups without items dropped. A misdeclared menu throws, so
// it fails as soon as the app layout renders during development rather than silently missing.
export function buildNavigation(
  routes: readonly NavRoute[],
  ability: ReturnType<typeof defineAbilityFor> = defineAbilityFor([]),
): NavSection[] {
  return buildMenu(routes, ability).sections;
}

// The item with this route ID in the visible menu, at any depth.
export function findNavItem(sections: readonly NavSection[], routeId: string) {
  return findItem(
    sections.flatMap((section) => section.items),
    routeId,
  );
}

// What a menu parent's address shows, from the route IDs matched there, outermost first: undefined
// when no menu parent owns the address or the account sees the overview sub-item at it; otherwise
// the parent and the first page the account sees under it, in menu order and through nested
// parents, or null when it sees none.
export function findMenuParentPage(
  routes: readonly NavRoute[],
  ability: ReturnType<typeof defineAbilityFor>,
  addressRouteIds: readonly string[],
): { parentId: string; page: string | null } | undefined {
  const { sections, parentIds } = buildMenu(routes, ability);
  const parentId = addressRouteIds.findLast((routeId) => parentIds.has(routeId));
  if (parentId === undefined) {
    return undefined;
  }
  // An overview is the parent's index route, so it shares the parent's address.
  const leafId = addressRouteIds.at(-1);
  if (leafId && leafId !== parentId && findNavItem(sections, leafId)) {
    return undefined;
  }
  let item = findNavItem(sections, parentId);
  if (!item) {
    return { parentId, page: null };
  }
  while (item.children[0]) {
    item = item.children[0];
  }
  return { parentId, page: item.to };
}

// Every route below a route object, for code that runs before it can reach the router, such as a
// layout's `beforeLoad`. The router holds these same objects, so once it exists their IDs and
// parents match `routesById`; route objects keep their children as an array.
export function listDescendantRoutes(route: AnyRoute): NavRoute[] {
  return Array.isArray(route.children)
    ? route.children.flatMap((child: AnyRoute) => [child, ...listDescendantRoutes(child)])
    : [];
}

// The visible menu, and the menu routes that have sub-items whatever the account may see.
function buildMenu(routes: readonly NavRoute[], ability: ReturnType<typeof defineAbilityFor>) {
  const entries = routes
    .flatMap((route) => {
      const { title, nav } = route.options.staticData ?? {};
      if (!nav) {
        return [];
      }
      if (!title) {
        throw new Error(`Menu route ${route.fullPath} needs a staticData.title`);
      }
      const isAllowed =
        !nav.permission ||
        ability.can(
          nav.permission.slice(nav.permission.indexOf(".") + 1),
          nav.permission.slice(0, nav.permission.indexOf(".")),
        );
      const item: NavItem = {
        id: route.id,
        to: route.fullPath,
        title,
        icon: nav.icon,
        children: [],
      };
      return [{ route, nav, item, isAllowed }];
    })
    .toSorted((a, b) => a.nav.order - b.nav.order);
  // Structure comes before permissions, so a parent stays a parent for an account that sees none of
  // its sub-items, and its address never becomes a page.
  const parentIds = new Set(entries.flatMap(({ route }) => findMenuAncestor(route)?.id ?? []));
  // Index routes end their full path with a slash; matching by address rather than by ID also finds
  // one behind pathless layouts.
  const routesByFullPath = new Map(routes.map((route) => [route.fullPath, route]));
  for (const { route } of entries) {
    // A parent only lists its sub-items; an overview page must be a sub-item itself.
    const indexRoute = routesByFullPath.get(`${route.fullPath}/`);
    if (parentIds.has(route.id) && indexRoute && !indexRoute.options.staticData?.nav) {
      throw new Error(
        `Menu route ${route.fullPath} has sub-items, so its own page must be a menu sub-item`,
      );
    }
  }
  // Denied items stay in the map, so the subtree under a denied parent hangs on an item that is
  // never placed and disappears with it.
  const itemsById = new Map(entries.map(({ route, item }) => [route.id, item]));
  const topLevel: { group: NavGroupId; item: NavItem }[] = [];
  for (const { route, nav, item, isAllowed } of entries) {
    if (!isAllowed) {
      continue;
    }
    const parent = findMenuAncestor(route);
    if (parent) {
      itemsById.get(parent.id)?.children.push(item);
    } else {
      topLevel.push({ group: nav.group, item });
    }
  }
  const sections = NAV_GROUPS.map((group) => ({
    ...group,
    items: pruneEmptyParents(
      topLevel.filter((entry) => entry.group === group.id).map((entry) => entry.item),
      parentIds,
    ),
  })).filter((section) => section.items.length > 0);
  return { sections, parentIds };
}

// The nearest route above this one that is itself a menu item; routes in between add no level.
function findMenuAncestor(route: NavRoute) {
  let ancestor = route.parentRoute;
  while (ancestor && !ancestor.options.staticData?.nav) {
    ancestor = ancestor.parentRoute;
  }
  return ancestor;
}

// Drops parents left without visible sub-items, from the deepest level up, so a parent never
// leads nowhere and one emptied by its own sub-items' pruning goes too.
function pruneEmptyParents(items: readonly NavItem[], parentIds: ReadonlySet<string>): NavItem[] {
  return items.flatMap((item) => {
    const children = pruneEmptyParents(item.children, parentIds);
    return parentIds.has(item.id) && children.length === 0 ? [] : [{ ...item, children }];
  });
}

// Depth first, so a sub-item is found under whichever parent holds it.
function findItem(items: readonly NavItem[], routeId: string): NavItem | undefined {
  for (const item of items) {
    const found = item.id === routeId ? item : findItem(item.children, routeId);
    if (found) {
      return found;
    }
  }
  return undefined;
}
