import { createMemoryHistory, createRoute } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { leaveSession, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { PageTab } from "#/lib/types/tabs.types.ts";
import { readTabsCache, writeTabsCache } from "#/lib/utils/tabs-storage.util.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { createPageTabsStore } from "./page-tabs-store.factory.ts";

// Node has no document navigation; a session end is observed as a requested page load.
const { startPageLoad } = vi.hoisted(() => ({ startPageLoad: vi.fn<(href: string) => void>() }));
vi.mock("#/lib/utils/page-load.util.ts", () => ({ startPageLoad }));

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  email: "store@example.test",
  name: "Store",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  preferences: preferencesSchema.parse({}),
  locale: "en",
  permissions: [],
};
const A = { path: "/__tabs-store/a", href: "/__tabs-store/a" };
const B = { path: "/__tabs-store/b", href: "/__tabs-store/b?page=2" };
const cleanups: (() => void)[] = [];
let storage: Map<string, string>;

beforeEach(() => {
  storage = new Map();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  startPageLoad.mockReset();
  vi.unstubAllGlobals();
});

// The real router and Query cache with one fixture page under the signed-in layout.
async function createStore(
  savedTabs: readonly PageTab[] = [A, B],
  href = A.href,
  account = ACCOUNT,
) {
  const app = Object.values(routeTree.children ?? {}).find((route) => route.options.id === "/_app");
  const children = app?.children;
  if (!app || !children) {
    throw new Error("Expected the application route and its children");
  }
  const page = createRoute({
    getParentRoute: () => app,
    path: "__tabs-store/$",
    staticData: { title: "navigation.systemGroup" },
  });
  app.addChildren([...Object.values(children), page]);
  cleanups.push(() => app.addChildren(children));
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: [href] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  const { queryClient } = router.options.context;
  setCachedAccount(queryClient, account);
  writeTabsCache(ACCOUNT.id, savedTabs);
  await router.load();
  cleanups.push(() => queryClient.clear());
  return {
    router,
    queryClient,
    ...createPageTabsStore(router, ACCOUNT.id, account.preferences.layout.isTabRestorationEnabled),
  };
}

it("does not restore prior addresses when the actual account disables session restoration", async () => {
  const account = {
    ...ACCOUNT,
    preferences: preferencesSchema.parse({ layout: { isTabRestorationEnabled: false } }),
  };
  const { store, queryClient } = await createStore([A, B], A.href, account);
  expect(paths(store.getState().tabs)).toEqual(["/", A.path]);
  setCachedAccount(queryClient, ACCOUNT);
  expect(paths(store.getState().tabs)).toEqual(["/", A.path]);
  store.getState().openTab(B);
  expect(paths(store.getState().tabs)).toEqual(["/", A.path, B.path]);
});

function paths(tabs: readonly PageTab[]) {
  return tabs.map((tab) => tab.path);
}

it("persists the cleaned restored list when attached and every change until detached", async () => {
  const { store, attach } = await createStore([
    A,
    { path: "/__tabs-missing/x", href: "/__tabs-missing/x" },
  ]);
  expect(readTabsCache(ACCOUNT.id)).toHaveLength(2);

  const detach = attach();
  expect(paths(readTabsCache(ACCOUNT.id))).toStrictEqual(["/", A.path]);

  store.getState().openTab(B);
  expect(paths(readTabsCache(ACCOUNT.id))).toStrictEqual(["/", A.path, B.path]);

  detach();
  store.getState().moveTab(B.path, -1);
  expect(paths(store.getState().tabs)).toStrictEqual(["/", A.path, B.path]);
  expect(paths(readTabsCache(ACCOUNT.id))).toStrictEqual(["/", A.path, B.path]);
});

it("refuses actions and storage writes once the session ends, while its page load is pending", async () => {
  const { store, attach, queryClient } = await createStore();
  attach();

  leaveSession(queryClient, "/sign-in");
  expect(storage.has(TABS_STORAGE_KEY)).toBe(false);
  expect(startPageLoad).toHaveBeenCalledExactlyOnceWith("/sign-in");

  await store.getState().closeTabs(B.path, "one");
  store.getState().reportTitle(A.path, "Alpha");
  store.getState().openTab({ path: "/__tabs-store/c", href: "/__tabs-store/c" });

  expect(paths(store.getState().tabs)).toStrictEqual(["/", A.path, B.path]);
  expect(store.getState().titles).toStrictEqual({});
  expect(storage.has(TABS_STORAGE_KEY)).toBe(false);
});

it("abandons an action whose navigation is still running when the session detaches", async () => {
  const { router, store, attach } = await createStore();
  const detach = attach();

  const closing = store.getState().closeTabs(A.path, "one");
  detach();
  await closing;

  expect(router.state.resolvedLocation?.href).toBe(B.href);
  expect(paths(store.getState().tabs)).toStrictEqual(["/", A.path, B.path]);
});

it("hands a failed activation to the layout's error boundary", async () => {
  const { router, store } = await createStore();
  const failure = new Error("Navigation failed");
  vi.spyOn(router, "navigate").mockRejectedValue(failure);

  await store.getState().activateTab(B.path);

  expect(store.getState().error).toBe(failure);
});

it("does not navigate again to the tab already shown", async () => {
  const { router, store } = await createStore();
  const navigate = vi.spyOn(router, "navigate");

  await store.getState().activateTab(A.path);

  expect(navigate).not.toHaveBeenCalled();
});

it("keeps the entity title when a refresh is abandoned before the page remounts", async () => {
  const { router, store } = await createStore();
  store.getState().reportTitle(A.path, "Alpha");
  vi.spyOn(router, "invalidate").mockImplementation(async () => {
    await router.navigate({ href: "/" });
  });

  await store.getState().refreshTab(A.path);

  expect(store.getState().titles).toStrictEqual({ [A.path]: "Alpha" });
  expect(store.getState().refreshEpoch).toBe(0);
});

it("clears the entity title in the same update that remounts a refreshed page", async () => {
  const { store } = await createStore();
  store.getState().reportTitle(A.path, "Alpha");
  const updates: { titles: object; refreshEpoch: number }[] = [];
  store.subscribe(({ titles, refreshEpoch }) => updates.push({ titles, refreshEpoch }));

  await store.getState().refreshTab(A.path);

  expect(store.getState().refreshEpoch).toBe(1);
  expect(store.getState().titles).toStrictEqual({});
  // Before the remount every update keeps the title; the remounting update is the one that clears it.
  expect(
    updates
      .filter(({ refreshEpoch }) => refreshEpoch === 0)
      .every(({ titles }) => A.path in titles),
  ).toBe(true);
  expect(updates.find(({ refreshEpoch }) => refreshEpoch === 1)?.titles).toStrictEqual({});
  expect(store.getState().notice).toMatchObject({ kind: "refreshed" });
});

it("navigates away before closing the destination of a navigation still loading", async () => {
  const { router, store, attach } = await createStore();
  attach();

  const opening = router.navigate({ href: B.href });
  const closing = store.getState().closeTabs(B.path, "one");
  await Promise.all([opening, closing]);

  expect(router.state.resolvedLocation?.href).toBe(A.href);
  expect(paths(store.getState().tabs)).toStrictEqual(["/", A.path]);
});

it("confirms before refreshing an active business draft and leaves invalidation/epoch unchanged on cancellation", async () => {
  const { router, store } = await createStore();
  const invalidate = vi.spyOn(router, "invalidate");
  const before = store.getState().refreshEpoch;
  const confirm = vi.fn<() => Promise<boolean>>(async () => false);
  const unregister = store.getState().registerBeforeRefresh(confirm);
  await store.getState().refreshTab("/__tabs-store/a");
  expect(confirm).toHaveBeenCalledOnce();
  expect(invalidate).not.toHaveBeenCalled();
  expect(store.getState().refreshEpoch).toBe(before);
  unregister();
});

it("keeps the legacy preparation slot's replacement and ownership-safe cleanup", async () => {
  const { store } = await createStore();
  const first = vi.fn<() => Promise<boolean>>(async () => false);
  const second = vi.fn<() => Promise<boolean>>(async () => false);
  const unregisterFirst = store.getState().registerBeforeRefresh(first);
  const unregisterSecond = store.getState().registerBeforeRefresh(second);
  unregisterFirst();
  await store.getState().refreshTab(A.path);
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledOnce();
  unregisterSecond();
  await store.getState().refreshTab(A.path);
  expect(first).not.toHaveBeenCalled();
  expect(store.getState().refreshEpoch).toBe(1);
});

it("runs cooperative guards before data preparation and releases their token after a rejected preparation", async () => {
  const { store, router } = await createStore();
  const order: string[] = [];
  const invalidate = vi.spyOn(router, "invalidate");
  const release = vi.fn<() => void>(() => {
    order.push("release");
  });
  const unregister = store.getState().registerRefreshGuard({
    confirm: async () => {
      order.push("guard");
      return true;
    },
    isCurrent: () => true,
    accept: () => {
      order.push("accept");
      return true;
    },
    release,
  });
  store.getState().registerBeforeRefresh(async () => {
    order.push("prepare");
    return false;
  });
  await store.getState().refreshTab(A.path);
  expect(order).toStrictEqual(["guard", "prepare", "release"]);
  expect(release).toHaveBeenCalledOnce();
  expect(invalidate).not.toHaveBeenCalled();
  expect(store.getState().refreshEpoch).toBe(0);
  unregister();
});
