import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import type { NavItem } from "#/lib/utils/navigation.util.ts";

type NavMenuItemsProps = {
  items: readonly NavItem[];
  matchedIds: readonly string[];
  region?: "light" | "dark";
  headerEntryId?: string;
};

// Menu items inside a popup menu, at any depth: a page is a link, and a parent opens its own items
// in a submenu to the right on hover, click, tap or the right arrow key. The current page and the
// parents leading to it are bold; only the page is marked current.
export function NavMenuItems({ items, matchedIds, region, headerEntryId }: NavMenuItemsProps) {
  const { t } = useTranslation(["common"]);
  return items.map((item) => {
    const isCurrent = matchedIds.includes(item.id);
    return item.children.length > 0 ? (
      <DropdownMenuSub key={item.id}>
        <DropdownMenuSubTrigger
          data-current-trail={isCurrent || undefined}
          aria-current={isCurrent ? true : undefined}
          className="min-h-9 data-current-trail:font-semibold pointer-coarse:min-h-11"
        >
          {t(item.title)}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent
          className={region === "dark" ? "dark min-w-44" : "min-w-44"}
          data-header-menu={headerEntryId ? "" : undefined}
          data-header-entry={headerEntryId}
          data-appearance-region={region}
          style={{ colorScheme: region }}
        >
          <NavMenuItems
            items={item.children}
            matchedIds={matchedIds}
            region={region}
            headerEntryId={headerEntryId}
          />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    ) : (
      <DropdownMenuItem
        key={item.id}
        aria-current={isCurrent ? "page" : undefined}
        className="min-h-9 pointer-coarse:min-h-11 current:font-semibold"
        render={<Link to={item.to} activeOptions={{ exact: true }} />}
      >
        {t(item.title)}
      </DropdownMenuItem>
    );
  });
}
