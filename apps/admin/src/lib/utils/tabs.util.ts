import { HOME_TAB } from "#/lib/constants/tabs.constants.ts";
import type { PageTab, TabCloseMode } from "#/lib/types/tabs.types.ts";

// A page has one identity across query/hash changes; Home exists first before any other tab opens.
export function openPageTab(tabs: readonly PageTab[], tab: PageTab): readonly PageTab[] {
  const existing = tabs.find((item) => item.path === tab.path);
  if (existing?.href === tab.href) {
    return tabs;
  }
  if (existing) {
    return tabs.map((item) => (item.path === tab.path ? tab : item));
  }
  if (tab.path === HOME_TAB.path) {
    return [tab, ...tabs];
  }
  return tabs.some((item) => item.path === HOME_TAB.path)
    ? [...tabs, tab]
    : [HOME_TAB, ...tabs, tab];
}

// Menu scopes are relative to the operated tab; none of them may remove Home.
export function getTabsToClose(tabs: readonly PageTab[], path: string, mode: TabCloseMode) {
  const index = tabs.findIndex((tab) => tab.path === path);
  if (index < 0) {
    return [];
  }
  return tabs
    .filter((tab, itemIndex) => {
      if (tab.path === HOME_TAB.path) {
        return false;
      }
      switch (mode) {
        case "one":
          return tab.path === path;
        case "others":
          return tab.path !== path;
        case "left":
          return itemIndex < index;
        case "right":
          return itemIndex > index;
        case "all":
          return true;
      }
    })
    .map((tab) => tab.path);
}

// Choose the surviving right neighbor before the left; callers navigate before committing removal.
export function planTabClose(
  tabs: readonly PageTab[],
  activePath: string,
  requested: readonly string[],
) {
  const paths = tabs
    .filter((tab) => tab.path !== HOME_TAB.path && requested.includes(tab.path))
    .map((tab) => tab.path);
  const activeIndex = tabs.findIndex((tab) => tab.path === activePath);
  const destination = paths.includes(activePath)
    ? (tabs.slice(activeIndex + 1).find((tab) => !paths.includes(tab.path)) ??
      tabs.slice(0, activeIndex).findLast((tab) => !paths.includes(tab.path)))
    : undefined;
  return { paths, destination };
}

// Dragging supplies only non-Home identities; reject stale or malformed permutations as a whole.
export function reorderPageTabs(
  tabs: readonly PageTab[],
  paths: readonly string[],
): readonly PageTab[] {
  const movable = tabs.filter((tab) => tab.path !== HOME_TAB.path);
  if (
    paths.length !== movable.length ||
    new Set(paths).size !== paths.length ||
    paths.includes(HOME_TAB.path)
  ) {
    return tabs;
  }
  const byPath = new Map(movable.map((tab) => [tab.path, tab]));
  const ordered = paths.flatMap((path) => {
    const tab = byPath.get(path);
    return tab ? [tab] : [];
  });
  if (ordered.length !== movable.length || ordered.every((tab, index) => tab === movable[index])) {
    return tabs;
  }
  return [tabs.find((tab) => tab.path === HOME_TAB.path) ?? HOME_TAB, ...ordered];
}

// Keyboard menu moves share the same Home and permutation rules as pointer sorting.
export function movePageTab(
  tabs: readonly PageTab[],
  path: string,
  direction: -1 | 1,
): readonly PageTab[] {
  const movable = tabs.filter((tab) => tab.path !== HOME_TAB.path).map((tab) => tab.path);
  const index = movable.indexOf(path);
  const neighbor = movable[index + direction];
  if (index < 0 || neighbor === undefined) {
    return tabs;
  }
  movable[index] = neighbor;
  movable[index + direction] = path;
  return reorderPageTabs(tabs, movable);
}
