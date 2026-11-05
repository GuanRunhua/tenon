import { useMatches, useRouter } from "@tanstack/react-router";
import { createContext, useCallback, useContext, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import type { PageTabsStore } from "#/lib/factories/page-tabs-store.factory.ts";
import type { PageTabsState, PageTabView } from "#/lib/types/tabs.types.ts";
import { getTabTitleKey } from "#/lib/utils/tabs-router.util.ts";
import { getTabsToClose } from "#/lib/utils/tabs.util.ts";

// Carries the session's store, never its state, so a tab change re-renders only its subscribers.
export const PageTabsContext = createContext<PageTabsStore | undefined>(undefined);

// PageHeader also renders outside the signed-in layout, where title reporting is unnecessary.
export function useOptionalPageTabsStore() {
  return useContext(PageTabsContext);
}

// Signed-in navigation consumes the layout's single tab owner rather than duplicating page state.
export function usePageTabsStore() {
  const store = useOptionalPageTabsStore();
  if (!store) {
    throw new Error("Page tabs require the signed-in PageTabsProvider");
  }
  return store;
}

// Subscribes to one selection: the component re-renders only when that selection changes.
export function usePageTabs<T>(selector: (state: PageTabsState) => T): T {
  return useStore(usePageTabsStore(), selector);
}

// The rendered page's path; it changes with the page, not when a navigation starts.
export function useActivePagePath() {
  return useMatches({ select: (matches) => matches.at(-1)?.pathname ?? "/" });
}

// Leaves the shown page as a Cancel means it: while the tab bar shows, its tab closes, asking once
// with the named close prompt when it holds unsaved input. Otherwise `leave` navigates away, and the
// page guard asks before unsaved input is discarded.
export function useCloseShownPage() {
  const store = usePageTabsStore();
  const path = useActivePagePath();
  return useCallback(
    (leave: () => void) => {
      const { hasTabBar, tabs, closeTabs } = store.getState();
      // Home and a page without an open tab have no tab to close.
      if (!hasTabBar() || !getTabsToClose(tabs, path, "one").length) {
        leave();
        return;
      }
      void closeTabs(path, "one");
    },
    [path, store],
  );
}

// Tabs titled in the current language: a page's reported entity name, else its route title.
export function usePageTabViews(): readonly PageTabView[] {
  const router = useRouter();
  const { t } = useTranslation(["common"]);
  const tabs = usePageTabs((state) => state.tabs);
  const titles = usePageTabs((state) => state.titles);
  return useMemo(
    () =>
      tabs.map((tab) => ({ ...tab, title: titles[tab.path] ?? t(getTabTitleKey(router, tab)) })),
    [router, t, tabs, titles],
  );
}
