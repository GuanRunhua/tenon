import type { RemixiconComponentType } from "@remixicon/react";
import type { StaticDataRouteOption } from "@tanstack/react-router";
import type { ParseKeys } from "i18next";

import { NAV_GROUPS } from "#/lib/constants/navigation.constants.ts";
import type { NavGroupId } from "#/lib/types/navigation.types.ts";
import { defineAbilityFor } from "@tenon/contracts/permissions";

// The route fields the menu reads, as the router's `routesById` holds them.
type NavRoute = {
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
// sub-items by `order`, groups without items dropped. A misdeclared menu throws, so it fails as
// soon as the app layout renders during development rather than silently missing.
export function buildNavigation(
  routes: readonly NavRoute[],
  ability: ReturnType<typeof defineAbilityFor> = defineAbilityFor([]),
): NavSection[] {
  const entries = routes
    .flatMap((route) => {
      const { title, nav } = route.options.staticData ?? {};
      if (
        !nav ||
        (nav.permission &&
          !ability.can(
            nav.permission.slice(nav.permission.indexOf(".") + 1),
            nav.permission.slice(0, nav.permission.indexOf(".")),
          ))
      ) {
        return [];
      }
      if (!title) {
        throw new Error(`Menu route ${route.fullPath} needs a staticData.title`);
      }
      const item: NavItem = {
        id: route.id,
        to: route.fullPath,
        title,
        icon: nav.icon,
        children: [],
      };
      return [{ route, nav, item }];
    })
    .toSorted((a, b) => a.nav.order - b.nav.order);
  const itemsById = new Map(entries.map(({ route, item }) => [route.id, item]));
  const topLevel: { group: NavGroupId; item: NavItem }[] = [];
  for (const { route, nav, item } of entries) {
    const parent = findMenuAncestor(route);
    if (!parent) {
      topLevel.push({ group: nav.group, item });
    } else if (findMenuAncestor(parent)) {
      throw new Error(
        `Menu route ${route.fullPath} is a third level; menus nest one level at most`,
      );
    } else {
      itemsById.get(parent.id)?.children.push(item);
    }
  }
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: topLevel.filter((entry) => entry.group === group.id).map((entry) => entry.item),
  })).filter((section) => section.items.length > 0);
}

// The nearest route above this one that is itself a menu item; routes in between add no level.
function findMenuAncestor(route: NavRoute) {
  let ancestor = route.parentRoute;
  while (ancestor && !ancestor.options.staticData?.nav) {
    ancestor = ancestor.parentRoute;
  }
  return ancestor;
}
