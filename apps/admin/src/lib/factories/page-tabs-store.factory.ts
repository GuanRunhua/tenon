import { flushSync } from "react-dom";
import { createStore } from "zustand";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { HOME_TAB } from "#/lib/constants/tabs.constants.ts";
import type { PageRefreshGuard } from "#/lib/types/page-guard.types.ts";
import type {
  PageTab,
  PageTabsState,
  TabsAction,
  TabsNotice,
  TabsState,
} from "#/lib/types/tabs.types.ts";
import type { AppRouter } from "#/lib/utils/tabs-router.util.ts";
import { getCommittedPage, getTabTitleKey, resolvePageTab } from "#/lib/utils/tabs-router.util.ts";
import { createTabsState, reduceTabsState } from "#/lib/utils/tabs-state.util.ts";
import { readTabsCache, writeTabsCache } from "#/lib/utils/tabs-storage.util.ts";
import { getTabsToClose, movePageTab, planTabClose } from "#/lib/utils/tabs.util.ts";

type TabOperation = {
  isCancelled: boolean;
  nextHref: string | undefined;
  navigationId?: string;
  isWaitingForNavigation?: boolean;
  unsubscribe?: () => void;
};

// Restores the account's saved tabs that still match a titled application page, then the page shown.
function restoreTabs(router: AppRouter, accountId: string, isRestorationEnabled: boolean) {
  const seen = new Set<string>();
  const savedTabs = !isRestorationEnabled ? [] : readTabsCache(accountId);
  const restored = savedTabs.flatMap((tab) => {
    const resolved = resolvePageTab(router, tab.href);
    if (resolved?.tab.path !== tab.path || seen.has(tab.path)) {
      return [];
    }
    // Deduplicate only validated identities so an invalid record cannot hide a later valid one.
    seen.add(tab.path);
    return [resolved.tab];
  });
  const initial = createTabsState(restored);
  const page = getCommittedPage(router.state);
  return page ? reduceTabsState(initial, { type: "open", tab: page.tab }) : initial;
}

// One signed-in session's tab store. `attach` starts persistence and returns its cleanup; every
// asynchronous completion and storage write still needs the store's account cached, which a session
// end removes before its page load.
export function createPageTabsStore(
  router: AppRouter,
  accountId: string,
  isRestorationEnabled: boolean,
) {
  const { queryClient, i18n } = router.options.context;
  // Unique per store, so neither an earlier page load's nor an earlier session's history entry matches.
  const navigationPrefix = `${performance.timeOrigin}:${performance.now()}`;
  let navigationCount = 0;
  let isAttached = true;
  let currentOperation: TabOperation | undefined;
  let beforeRefresh: (() => Promise<boolean>) | undefined;
  const refreshGuards = new Set<PageRefreshGuard>();

  // The page on screen, or the destination of a navigation still loading: closing that tab must
  // navigate away first, or the navigation would reopen it when it commits.
  function getShownPath() {
    const pending =
      router.state.status === "pending"
        ? resolvePageTab(router, router.latestLocation.href)
        : undefined;
    return pending?.tab.path ?? router.state.matches.at(-1)?.pathname ?? HOME_TAB.path;
  }

  function ownsSession() {
    return isAttached && getCachedAccount(queryClient)?.id === accountId;
  }

  const store = createStore<PageTabsState>()((set, get) => {
    // Several actions land as one store update, so no subscriber sees a state between them.
    function apply(...actions: TabsAction[]) {
      set((state) => actions.reduce<TabsState>(reduceTabsState, state));
    }

    function announce(notice: Omit<TabsNotice, "id">) {
      set((state) => ({ notice: { ...notice, id: (state.notice?.id ?? 0) + 1 } }));
    }

    function titleOf(tab: PageTab) {
      return get().titles[tab.path] ?? i18n.t(getTabTitleKey(router, tab));
    }

    // A second navigation, even back to the same URL, supersedes a destructive action's intent.
    async function runOperation(work: (operation: TabOperation) => Promise<void>) {
      if (!ownsSession()) {
        return;
      }
      const previous = currentOperation;
      if (previous && !previous.isWaitingForNavigation) {
        return;
      }
      // A declined history blocker leaves navigate() pending in this Router version. A later user
      // action replaces that waiting intent; its marker prevents the old promise from deleting late.
      if (previous) {
        previous.isCancelled = true;
        previous.unsubscribe?.();
      }
      const operation: TabOperation = { isCancelled: false, nextHref: undefined };
      currentOperation = operation;
      set({ isBusy: true });
      const unsubscribe = router.subscribe("onBeforeNavigate", ({ toLocation }) => {
        if (
          operation.nextHref === toLocation.href &&
          (operation.navigationId === undefined ||
            toLocation.state.tabNavigationId === operation.navigationId)
        ) {
          operation.nextHref = undefined;
          operation.isWaitingForNavigation = false;
          if (isAttached) {
            set({ isBusy: true });
          }
        } else {
          operation.isCancelled = true;
        }
      });
      operation.unsubscribe = unsubscribe;
      try {
        await work(operation);
      } catch (failure) {
        if (!operation.isCancelled && ownsSession()) {
          set({ error: failure });
        }
      } finally {
        unsubscribe();
        if (currentOperation === operation) {
          currentOperation = undefined;
          if (isAttached) {
            set({ isBusy: false });
          }
        }
      }
    }

    // Router promises can also settle after a blocker or replacement; verify the committed destination.
    async function navigateForOperation(tab: PageTab, operation: TabOperation) {
      operation.nextHref = tab.href;
      operation.navigationId = `${navigationPrefix}:${++navigationCount}`;
      operation.isWaitingForNavigation = true;
      // Only an accepted navigation locks destructive controls. Cancellation has no public Router
      // event, so a rejected confirmation must not strand the interface behind its pending promise.
      set({ isBusy: false });
      await router.navigate({ href: tab.href, state: { tabNavigationId: operation.navigationId } });
      const page = getCommittedPage(router.state);
      return (
        !operation.isCancelled &&
        ownsSession() &&
        page?.tab.path === tab.path &&
        page.tab.href === tab.href
      );
    }

    return {
      ...restoreTabs(router, accountId, isRestorationEnabled),
      isBusy: false,
      notice: undefined,
      error: undefined,
      openTab: (tab) => {
        if (ownsSession()) {
          apply({ type: "open", tab });
        }
      },
      // Ordinary navigation remains possible while a close is pending, and supersedes that close.
      // A tab already shown or being loaded is not navigated again, which would add a history entry.
      activateTab: async (path) => {
        const tab = get().tabs.find((item) => item.path === path);
        if (!tab || router.latestLocation.href === tab.href || !ownsSession()) {
          return;
        }
        try {
          await router.navigate({ href: tab.href });
        } catch (failure) {
          if (ownsSession()) {
            set({ error: failure });
          }
        }
      },
      closeTabs: (path, mode) =>
        runOperation(async (operation) => {
          const currentTabs = get().tabs;
          const plan = planTabClose(
            currentTabs,
            getShownPath(),
            getTabsToClose(currentTabs, path, mode),
          );
          if (!plan.paths.length) {
            return;
          }
          if (plan.destination && !(await navigateForOperation(plan.destination, operation))) {
            return;
          }
          if (operation.isCancelled || !ownsSession()) {
            return;
          }
          apply({ type: "close", paths: plan.paths });
          announce({ kind: "closed", count: plan.paths.length, title: "" });
        }),
      registerRefreshGuard: (guard) => {
        refreshGuards.add(guard);
        return () => {
          refreshGuards.delete(guard);
        };
      },
      registerBeforeRefresh: (confirm) => {
        beforeRefresh = confirm;
        return () => {
          if (beforeRefresh === confirm) {
            beforeRefresh = undefined;
          }
        };
      },
      refreshTab: (path) =>
        runOperation(async (operation) => {
          const tab = get().tabs.find((item) => item.path === path);
          if (!tab) {
            return;
          }
          if (
            router.latestLocation.href !== tab.href &&
            !(await navigateForOperation(tab, operation))
          ) {
            return;
          }
          const { href } = tab;
          // The refresh continues only while this session still shows the tab it was asked for.
          function isStillShown() {
            return (
              ownsSession() &&
              !operation.isCancelled &&
              getCommittedPage(router.state)?.tab.href === href
            );
          }
          if (!ownsSession() || operation.isCancelled) {
            return;
          }
          const guards = [...refreshGuards];
          // Guard approval must remain current across data preparation and Router invalidation.
          function canRefresh() {
            return (
              isStillShown() &&
              guards.length === refreshGuards.size &&
              guards.every((guard) => refreshGuards.has(guard) && guard.isCurrent())
            );
          }
          try {
            for (const guard of guards) {
              if (!(await guard.confirm()) || !refreshGuards.has(guard) || !isStillShown()) {
                return;
              }
            }
            if (!canRefresh()) {
              return;
            }
            if (beforeRefresh && !(await beforeRefresh())) {
              return;
            }
            if (!canRefresh()) {
              return;
            }
            const activeMatches = new Set(router.state.matches.map((match) => match.id));
            operation.nextHref = tab.href;
            await router.invalidate({ filter: (match) => activeMatches.has(match.id), sync: true });
            if (!canRefresh() || !guards.every((guard) => guard.accept())) {
              return;
            }
            // Accept before remount: owner cleanup cannot release the seal during the real refetch.
            flushSync(() => apply({ type: "clear-title", path }, { type: "refresh" }));
            // Query excludes static/disabled queries and shares the remounted observers' requests.
            await queryClient.refetchQueries({ type: "active" }, { cancelRefetch: false });
            if (!isStillShown()) {
              return;
            }
            announce({ kind: "refreshed", count: 1, title: titleOf(tab) });
          } finally {
            for (const guard of guards) {
              guard.release();
            }
          }
        }),
      moveTab: (path, direction) => {
        const { isBusy, tabs } = get();
        if (isBusy || !ownsSession()) {
          return;
        }
        const moved = movePageTab(tabs, path, direction);
        if (moved === tabs) {
          return;
        }
        apply({
          type: "reorder",
          paths: moved.filter((tab) => tab.path !== HOME_TAB.path).map((tab) => tab.path),
        });
        const index = moved.findIndex((item) => item.path === path);
        const tab = moved[index];
        if (tab) {
          announce({
            kind: "moved",
            count: moved.length,
            position: index + 1,
            title: titleOf(tab),
          });
        }
      },
      reorderTabs: (paths) => {
        if (!get().isBusy && ownsSession()) {
          apply({ type: "reorder", paths });
        }
      },
      // Only the page on screen names its tab; the reducer ignores Home and unchanged titles.
      reportTitle: (path, title) => {
        const page = getCommittedPage(router.state);
        if (!page || page.tab.path !== path || !ownsSession()) {
          return;
        }
        // A header can report before the session effect registers its committed page.
        const text = title.trim();
        apply(
          { type: "open", tab: page.tab },
          { type: "title", path, title: text && text !== i18n.t(page.titleKey) ? text : undefined },
        );
      },
    };
  });

  function attach() {
    isAttached = true;
    if (ownsSession()) {
      writeTabsCache(accountId, store.getState().tabs);
    }
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.tabs !== previous.tabs && ownsSession()) {
        writeTabsCache(accountId, state.tabs);
      }
    });
    return () => {
      unsubscribe();
      isAttached = false;
      beforeRefresh = undefined;
      refreshGuards.clear();
      if (currentOperation) {
        currentOperation.isCancelled = true;
        currentOperation.unsubscribe?.();
      }
    };
  }

  return { store, attach };
}

export type PageTabsStore = ReturnType<typeof createPageTabsStore>["store"];
