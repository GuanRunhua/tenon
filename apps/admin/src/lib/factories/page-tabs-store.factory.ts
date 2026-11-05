import { flushSync } from "react-dom";
import { createStore } from "zustand";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { HOME_TAB } from "#/lib/constants/tabs.constants.ts";
import type { PageRefreshGuard } from "#/lib/types/page-guard.types.ts";
import type {
  PageTab,
  PageTabsState,
  TabDraft,
  TabsAction,
  TabsNotice,
  TabsPrompt,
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
  // Declines a confirmation the operation is still waiting on once it is cancelled.
  abort: AbortController;
  // The paths a close removes, and whether its prompt accepted discarding their drafts.
  closingPaths?: ReadonlySet<string>;
  isDiscardAccepted?: boolean;
  // Runs once Router accepts the operation's navigation, before the destination loads.
  onAccepted?: () => void;
};

function cancelOperation(operation: TabOperation) {
  operation.isCancelled = true;
  operation.abort.abort();
}

// Only a destination inside the signed-in layout keeps this session's store, and with it a draft.
function isSignedInRoute(routeId: string) {
  return routeId === "/_app" || routeId.startsWith("/_app/");
}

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
  // Drafts live only in memory, keyed by tab path and form key, and end with this store, which a
  // session end discards. Mounted protected forms register by the same keys and report whether
  // they are live: dirty and retainable if their page were left now.
  const drafts = new Map<string, Map<string, TabDraft>>();
  const draftForms = new Map<string, Map<string, { isLive: boolean }>>();
  let draftRevision = 0;
  // Retention follows the visible tab bar: without it, every departure asks.
  let tabBars = 0;
  let settlePrompt: ((accepted: boolean) => void) | undefined;

  // The page on screen, or the destination of a navigation still loading: closing that tab must
  // navigate away first, or the navigation would reopen it when it commits.
  function getShownPath() {
    const pending =
      router.state.status === "pending"
        ? resolvePageTab(router, router.latestLocation.href)
        : undefined;
    return pending?.tab.path ?? router.state.matches.at(-1)?.pathname ?? HOME_TAB.path;
  }

  // The page rendered now, whose forms register their drafts under its path.
  function getPagePath() {
    return router.state.matches.at(-1)?.pathname;
  }

  function ownsSession() {
    return isAttached && getCachedAccount(queryClient)?.id === accountId;
  }

  // The paths that hold a stored draft, or whose open tab shows a live form while the bar is
  // mounted, since only then would leaving retain it. The previous list is kept while unchanged.
  function getDraftPaths(tabs: readonly PageTab[], previous: readonly string[]) {
    const paths = new Set(drafts.keys());
    if (tabBars > 0) {
      for (const [path, forms] of draftForms) {
        if (
          tabs.some((tab) => tab.path === path) &&
          [...forms.values()].some((form) => form.isLive)
        ) {
          paths.add(path);
        }
      }
    }
    return previous.length === paths.size && previous.every((path) => paths.has(path))
      ? previous
      : [...paths];
  }

  const store = createStore<PageTabsState>()((set, get) => {
    // Several actions land as one store update, so no subscriber sees a state between them; an
    // opened tab can mark its live form in the same update.
    function apply(...actions: TabsAction[]) {
      set((state) => {
        const next = actions.reduce<TabsState>(reduceTabsState, state);
        const draftPaths = getDraftPaths(next.tabs, state.draftPaths);
        return draftPaths === state.draftPaths ? next : { ...next, draftPaths };
      });
    }

    function announce(notice: Omit<TabsNotice, "id">) {
      set((state) => ({ notice: { ...notice, id: (state.notice?.id ?? 0) + 1 } }));
    }

    function titleOf(tab: PageTab) {
      return get().titles[tab.path] ?? i18n.t(getTabTitleKey(router, tab));
    }

    // Publishes the paths that hold a stored or live draft.
    function syncDraftPaths() {
      const { tabs, draftPaths } = get();
      const next = getDraftPaths(tabs, draftPaths);
      if (next !== draftPaths) {
        set({ draftPaths: next });
      }
    }

    function dropStoredDrafts(paths: Iterable<string>) {
      let isChanged = false;
      for (const path of paths) {
        isChanged = drafts.delete(path) || isChanged;
      }
      if (isChanged) {
        draftRevision += 1;
        syncDraftPaths();
      }
    }

    // One prompt at a time; a newer one, the operation's cancellation or detaching declines it.
    function ask(prompt: TabsPrompt, signal?: AbortSignal) {
      settlePrompt?.(false);
      return new Promise<boolean>((resolve) => {
        if (signal?.aborted) {
          resolve(false);
          return;
        }
        function settle(accepted: boolean) {
          signal?.removeEventListener("abort", decline);
          if (settlePrompt === settle) {
            settlePrompt = undefined;
            set({ prompt: undefined });
          }
          resolve(accepted);
        }
        function decline() {
          settle(false);
        }
        signal?.addEventListener("abort", decline, { once: true });
        settlePrompt = settle;
        set({ prompt });
      });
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
        cancelOperation(previous);
        previous.unsubscribe?.();
      }
      const operation: TabOperation = {
        isCancelled: false,
        nextHref: undefined,
        abort: new AbortController(),
      };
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
          operation.onAccepted?.();
          operation.onAccepted = undefined;
          if (isAttached) {
            set({ isBusy: true });
          }
        } else {
          cancelOperation(operation);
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
      draftPaths: [],
      prompt: undefined,
      answerPrompt: (accepted) => settlePrompt?.(accepted),
      isConfirming: () => settlePrompt !== undefined,
      // The bar's mount also decides whether live forms mark their tabs.
      registerTabBar: () => {
        tabBars += 1;
        syncDraftPaths();
        return () => {
          tabBars -= 1;
          syncDraftPaths();
        };
      },
      hasTabBar: () => tabBars > 0,
      // A second mounted form under the same path and key would mix drafts: development fails
      // loudly, and production leaves that form asking as it did before retention.
      registerDraftForm: (key) => {
        const path = getPagePath();
        if (path === undefined) {
          return undefined;
        }
        const forms = draftForms.get(path) ?? new Map<string, { isLive: boolean }>();
        if (forms.has(key)) {
          if (import.meta.env.DEV) {
            throw new Error(
              `Two mounted protected forms on ${path} share the draft key "${key}". ` +
                "Give each warnWhenUnsavedChanges its own draftKey.",
            );
          }
          return undefined;
        }
        const entry = { isLive: false };
        forms.set(key, entry);
        draftForms.set(path, forms);
        const isRegistered = () => draftForms.get(path)?.get(key) === entry;
        return {
          path,
          setLive: (isLive) => {
            if (isRegistered() && entry.isLive !== isLive) {
              entry.isLive = isLive;
              syncDraftPaths();
            }
          },
          // Only an open tab of this session keeps a draft; a page without a tab has none to
          // return to.
          put: (draft) => {
            if (!ownsSession() || !get().tabs.some((tab) => tab.path === path)) {
              return;
            }
            const stored = drafts.get(path) ?? new Map<string, TabDraft>();
            stored.set(key, draft);
            drafts.set(path, stored);
            draftRevision += 1;
            syncDraftPaths();
          },
          take: () => {
            const stored = drafts.get(path);
            const draft = stored?.get(key);
            if (!stored || !draft) {
              return undefined;
            }
            stored.delete(key);
            if (!stored.size) {
              drafts.delete(path);
            }
            draftRevision += 1;
            syncDraftPaths();
            return draft;
          },
          unregister: () => {
            if (!isRegistered()) {
              return;
            }
            forms.delete(key);
            if (!forms.size) {
              draftForms.delete(path);
            }
            if (entry.isLive) {
              syncDraftPaths();
            }
          },
        };
      },
      // A session end removes the cached account first, so its page load raises no leave prompt.
      hasDrafts: () => ownsSession() && get().draftPaths.length > 0,
      getShownDraftState: () => {
        const path = getPagePath();
        return {
          revision: draftRevision,
          hasStoredDraft: ownsSession() && path !== undefined && drafts.has(path),
        };
      },
      dropShownDrafts: () => {
        const path = getPagePath();
        if (path !== undefined) {
          dropStoredDrafts([path]);
        }
      },
      // A navigation keeps the shown page's tab open unless it is this store's own close of that
      // tab, identified by the navigation's history state.
      getDeparture: (target, navigationId) => {
        const path = getPagePath();
        const operation = currentOperation;
        const isClosing =
          path !== undefined &&
          navigationId !== undefined &&
          operation !== undefined &&
          !operation.isCancelled &&
          operation.navigationId === navigationId &&
          (operation.closingPaths?.has(path) ?? false);
        return {
          canRetain:
            tabBars > 0 &&
            !isClosing &&
            target.kind === "navigation" &&
            isSignedInRoute(target.next.routeId) &&
            get().tabs.some((tab) => tab.path === path) &&
            ownsSession(),
          isDiscardAccepted: isClosing && operation?.isDiscardAccepted === true,
        };
      },
      // Sign-out loses every draft, stored or live, so it asks first; without one it goes ahead.
      confirmSignOut: async () => {
        const count = get().draftPaths.length;
        if (!count || !ownsSession()) {
          return true;
        }
        return ask({ kind: "signOut", count });
      },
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
          // One named prompt covers every closing tab whose input would be lost, stored or live.
          const { draftPaths } = get();
          const drafted = currentTabs.filter(
            (tab) => plan.paths.includes(tab.path) && draftPaths.includes(tab.path),
          );
          if (drafted.length) {
            const isAccepted = await ask(
              { kind: "close", count: plan.paths.length, titles: drafted.map(titleOf) },
              operation.abort.signal,
            );
            if (!isAccepted || operation.isCancelled || !ownsSession()) {
              return;
            }
            operation.isDiscardAccepted = true;
          }
          operation.closingPaths = new Set(plan.paths);
          if (plan.destination && !(await navigateForOperation(plan.destination, operation))) {
            return;
          }
          if (operation.isCancelled || !ownsSession()) {
            return;
          }
          apply({ type: "close", paths: plan.paths });
          dropStoredDrafts(plan.paths);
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
          if (router.latestLocation.href !== tab.href) {
            // A background tab's stored draft would replay as its page mounts: discarding it is
            // confirmed first and happens once the navigation is accepted.
            if (drafts.has(path)) {
              if (
                !(await ask({ kind: "discard" }, operation.abort.signal)) ||
                operation.isCancelled ||
                !ownsSession()
              ) {
                return;
              }
              operation.onAccepted = () => dropStoredDrafts([path]);
            }
            if (!(await navigateForOperation(tab, operation))) {
              return;
            }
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
            // The confirmed refresh also drops the tab's stored drafts, so the remount replays none.
            dropStoredDrafts([path]);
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
      settlePrompt?.(false);
      if (currentOperation) {
        cancelOperation(currentOperation);
        currentOperation.unsubscribe?.();
      }
    };
  }

  return { store, attach };
}

export type PageTabsStore = ReturnType<typeof createPageTabsStore>["store"];
