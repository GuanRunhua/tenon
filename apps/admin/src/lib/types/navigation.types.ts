import type { RemixiconComponentType } from "@remixicon/react";
import type { ParseKeys } from "i18next";

import type { NAV_GROUPS } from "#/lib/constants/navigation.constants.ts";
import type { Permission } from "@tenon/contracts/permissions";

export type NavGroupId = (typeof NAV_GROUPS)[number]["id"];

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    // The page's name as a `common` key, so every page can show it: the menu, the breadcrumb and
    // tab titles read it.
    title?: ParseKeys<"common">;
    // A titled application page registers a tab by default; false excludes routes such as the 404.
    tab?: boolean;
    // Makes the route a menu item. A route under another menu item's route becomes its sub-item,
    // which uses only `order`; menus nest one level at most.
    nav?: {
      icon: RemixiconComponentType;
      group: NavGroupId;
      order: number;
      permission?: Permission;
    };
  }
}
