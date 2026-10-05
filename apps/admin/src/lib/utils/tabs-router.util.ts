import { PATH_PARSING_ORIGIN } from "#/lib/constants/navigation.constants.ts";
import type { PageTab } from "#/lib/types/tabs.types.ts";
import type { getRouter } from "#/router.tsx";

import { parseTabHref } from "./tabs-storage.util.ts";

export type AppRouter = ReturnType<typeof getRouter>;
type RouteMatches = AppRouter["state"]["matches"];

// A page has a tab when it is a titled application leaf that has not opted out, as the 404 does.
function getTabLeaf(matches: RouteMatches) {
  const leaf = matches.at(-1);
  if (
    !leaf?.staticData.title ||
    leaf.staticData.tab === false ||
    !matches.some((match) => match.routeId === "/_app")
  ) {
    return undefined;
  }
  return { leaf, titleKey: leaf.staticData.title };
}

// Public matching restores eligible pages and normalized paths without executing a loader.
export function resolvePageTab(router: AppRouter, value: string) {
  const href = parseTabHref(value);
  if (!href) {
    return undefined;
  }
  const url = new URL(href, PATH_PARSING_ORIGIN);
  const page = getTabLeaf(
    router.matchRoutes(url.pathname, router.options.parseSearch?.(url.search)),
  );
  return page && { tab: { path: page.leaf.pathname, href }, titleKey: page.titleKey };
}

// Only eligible, resolved pages register; pending, failed and prefetched matches cannot open tabs.
export function getCommittedPage(state: AppRouter["state"]) {
  const page = getTabLeaf(state.matches);
  if (
    !page ||
    state.status !== "idle" ||
    !state.resolvedLocation ||
    !parseTabHref(state.resolvedLocation.href) ||
    state.matches.some((match) => match.status !== "success")
  ) {
    return undefined;
  }
  return {
    tab: { path: page.leaf.pathname, href: state.resolvedLocation.href },
    titleKey: page.titleKey,
  };
}

// A tab's route title, used when its page reported no entity name. Restored and committed tabs
// always resolve; the 404 title only satisfies the type.
export function getTabTitleKey(router: AppRouter, tab: PageTab) {
  return resolvePageTab(router, tab.href)?.titleKey ?? "navigation.notFound";
}

// The rendered tab's root element; each control inside it carries its own data attribute.
export function getTabSelector(path: string) {
  return `[data-page-tab="${CSS.escape(path)}"]`;
}

// A tab's activation control, skipping tabs that are animating out; without a path, any tab's.
export function getTabActivateSelector(path?: string) {
  return `${path === undefined ? "[data-page-tab]" : getTabSelector(path)}[data-present="true"] [data-tab-activate]`;
}
