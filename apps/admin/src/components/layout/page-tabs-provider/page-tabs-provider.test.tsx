import { QueryObserver } from "@tanstack/react-query";
import { createMemoryHistory, createRoute, RouterContextProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useActivePagePath, usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { PageTab } from "#/lib/types/tabs.types.ts";
import { writeTabsCache } from "#/lib/utils/tabs-storage.util.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { PageTabsProvider } from "./page-tabs-provider.tsx";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "tabs@example.test",
  name: "Tabs",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  preferences: preferencesSchema.parse({}),
  locale: "en",
  permissions: [],
};
const cleanups: (() => void)[] = [];

beforeEach(() => {
  const storage = new Map<string, string>();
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
  vi.unstubAllGlobals();
});

// Seed the real ambient router/cache/storage. The static consumer captures public operations;
// browser acceptance separately covers React commits, focus and interactive state transitions.
async function renderTabs(
  savedTabs: readonly PageTab[] = [
    { path: "/", href: "/" },
    { path: "/__tabs-unit/a", href: "/__tabs-unit/a" },
    { path: "/__tabs-unit/b", href: "/__tabs-unit/b?page=2#row" },
  ],
  href = "/__tabs-unit/a",
) {
  if (!routeTree.children) {
    throw new Error("Expected the root route's children");
  }
  const app = Object.values(routeTree.children).find((route) => route.options.id === "/_app");
  if (!app) {
    throw new Error("Expected the application route");
  }
  const children = app.children;
  if (!children) {
    throw new Error("Expected the application route's children");
  }
  const page = createRoute({
    getParentRoute: () => app,
    path: "__tabs-unit/$",
    staticData: { title: "navigation.systemGroup" },
  });
  // Public Router definitions keep these fixture addresses valid independently of the 404 policy.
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
  setCachedAccount(router.options.context.queryClient, ACCOUNT);
  writeTabsCache(ACCOUNT.id, savedTabs);
  await router.load();
  const capture =
    vi.fn<(value: { store: ReturnType<typeof usePageTabsStore>; activePath: string }) => void>();
  function Consumer() {
    capture({ store: usePageTabsStore(), activePath: useActivePagePath() });
    return null;
  }
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <PageTabsProvider>
        <Consumer />
      </PageTabsProvider>
    </RouterContextProvider>,
  );
  const captured = capture.mock.calls[0]?.[0];
  if (!captured) {
    throw new Error("Expected a tabs store");
  }
  cleanups.push(() => router.options.context.queryClient.clear());
  return {
    router,
    store: captured.store,
    activePath: captured.activePath,
    queryClient: router.options.context.queryClient,
  };
}

it("filters cached 404 addresses while projecting the displayed unknown path without a selected tab", async () => {
  const valid = { path: "/__tabs-unit/b", href: "/__tabs-unit/b?page=2#row" };
  const { router, store, activePath } = await renderTabs(
    [
      { path: "/", href: "/?view=saved" },
      { path: "/__tabs-missing/old", href: "/__tabs-missing/old?view=saved#row" },
      valid,
    ],
    "/__tabs-missing/current?page=3#row",
  );
  expect(store.getState().tabs).toStrictEqual([{ path: "/", href: "/?view=saved" }, valid]);
  expect(activePath).toBe("/__tabs-missing/current");
  expect(store.getState().tabs.some((tab) => tab.path === activePath)).toBe(false);
  expect(router.state.resolvedLocation?.href).toBe("/__tabs-missing/current?page=3#row");
  await store.getState().activateTab(valid.path);
  expect(router.state.resolvedLocation?.href).toBe(valid.href);
});

it("retains only Home when a fresh session starts at an unknown deep link", async () => {
  const { store, activePath } = await renderTabs([], "/__tabs-missing/current?view=last#row");
  expect(store.getState().tabs).toStrictEqual([{ path: "/", href: "/" }]);
  expect(activePath).toBe("/__tabs-missing/current");
});

it("restores Router-normalized encoded paths and rejects mismatched saved identities", async () => {
  const encoded = { path: "/__tabs-unit/a/b", href: "/__tabs-unit/a%2Fb" };
  const { store } = await renderTabs([
    { path: encoded.path, href: "/__tabs-unit/other" },
    encoded,
    { path: encoded.path, href: "/__tabs-unit/a%2Fb?duplicate=true" },
    { path: "/wrong", href: "/__tabs-unit/other" },
    { path: "/__tabs-unit/raw%2Fencoded", href: "/__tabs-unit/raw%2Fencoded" },
  ]);
  expect(store.getState().tabs).toStrictEqual([
    { path: "/", href: "/" },
    encoded,
    { path: "/__tabs-unit/a", href: "/__tabs-unit/a" },
  ]);
});

it("refreshes current active observers without clearing static or background data", async () => {
  const { store, queryClient } = await renderTabs();
  const activeFetch = vi.fn<() => Promise<string>>(async () => "fresh active");
  const backgroundFetch = vi.fn<() => Promise<string>>(async () => "fresh background");
  const staticFetch = vi.fn<() => Promise<string>>(async () => "fresh static");
  const active = new QueryObserver(queryClient, {
    queryKey: ["active-page"],
    queryFn: activeFetch,
    staleTime: Infinity,
    initialData: "cached active",
  });
  cleanups.push(active.subscribe(() => {}));
  queryClient.setQueryData(["background-page"], "cached background");
  queryClient.setQueryDefaults(["background-page"], { queryFn: backgroundFetch });
  const staticQuery = new QueryObserver(queryClient, {
    queryKey: ["static-page"],
    queryFn: staticFetch,
    staleTime: "static",
    initialData: "cached static",
  });
  cleanups.push(staticQuery.subscribe(() => {}));
  const fetch = vi.spyOn(globalThis, "fetch");

  await store.getState().refreshTab("/__tabs-unit/a");

  expect(activeFetch).toHaveBeenCalledOnce();
  expect(backgroundFetch).not.toHaveBeenCalled();
  expect(staticFetch).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(["active-page"])).toBe("fresh active");
  expect(queryClient.getQueryData(["background-page"])).toBe("cached background");
  expect(queryClient.getQueryData(["static-page"])).toBe("cached static");
  expect(getCachedAccount(queryClient)).toStrictEqual(ACCOUNT);
  expect(fetch).not.toHaveBeenCalled();
});

it("navigates to a background tab's full URL before refreshing its newly active observer", async () => {
  const { router, store, queryClient } = await renderTabs();
  const fetchA = vi.fn<() => Promise<string>>(async () => "fresh A");
  const fetchB = vi.fn<() => Promise<string>>(async () => "fresh B");
  const observerA = new QueryObserver(queryClient, {
    queryKey: ["page-a"],
    queryFn: fetchA,
    staleTime: Infinity,
    initialData: "cached A",
  });
  const observerB = new QueryObserver(queryClient, {
    queryKey: ["page-b"],
    queryFn: fetchB,
    staleTime: Infinity,
    initialData: "cached B",
  });
  const unsubscribeA = observerA.subscribe(() => {});
  cleanups.push(unsubscribeA);
  let unsubscribeB: (() => void) | undefined;
  cleanups.push(() => unsubscribeB?.());
  cleanups.push(
    router.subscribe("onResolved", () => {
      if (router.state.resolvedLocation?.pathname === "/__tabs-unit/b" && !unsubscribeB) {
        unsubscribeA();
        unsubscribeB = observerB.subscribe(() => {});
      }
    }),
  );

  await store.getState().refreshTab("/__tabs-unit/b");

  expect(router.state.resolvedLocation?.href).toBe("/__tabs-unit/b?page=2#row");
  expect(fetchA).not.toHaveBeenCalled();
  expect(fetchB).toHaveBeenCalledOnce();
  expect(queryClient.getQueryData(["page-a"])).toBe("cached A");
  expect(queryClient.getQueryData(["page-b"])).toBe("fresh B");
});

it("closes the displayed tab after navigating to its right neighbour, and a background tab in place", async () => {
  const { router, store } = await renderTabs();

  await store.getState().closeTabs("/__tabs-unit/a", "one");

  expect(router.state.resolvedLocation?.href).toBe("/__tabs-unit/b?page=2#row");
  expect(store.getState().tabs.map((tab) => tab.path)).toStrictEqual(["/", "/__tabs-unit/b"]);
  expect(store.getState().notice).toMatchObject({ kind: "closed", count: 1 });

  await store.getState().activateTab("/");
  await store.getState().closeTabs("/__tabs-unit/b", "one");

  expect(router.state.resolvedLocation?.href).toBe("/");
  expect(store.getState().tabs.map((tab) => tab.path)).toStrictEqual(["/"]);
  expect(store.getState().notice?.id).toBe(2);
});

it("keeps a tab whose close was superseded by another navigation", async () => {
  const { router, store } = await renderTabs();

  const closing = store.getState().closeTabs("/__tabs-unit/a", "one");
  await router.navigate({ href: "/" });
  await closing;

  expect(router.state.resolvedLocation?.href).toBe("/");
  expect(store.getState().tabs.map((tab) => tab.path)).toContain("/__tabs-unit/a");
  expect(store.getState().isBusy).toBe(false);
});

it("records an entity title only from the displayed page and drops one that repeats the route title", async () => {
  const { router, store } = await renderTabs();
  const routeTitle = router.options.context.i18n.t("navigation.systemGroup");

  store.getState().reportTitle("/__tabs-unit/b", "Other page");
  store.getState().reportTitle("/__tabs-unit/a", "Alpha");
  expect(store.getState().titles).toStrictEqual({ "/__tabs-unit/a": "Alpha" });

  store.getState().reportTitle("/__tabs-unit/a", routeTitle);
  expect(store.getState().titles).toStrictEqual({});
});

it("announces a keyboard move with the tab's new position", async () => {
  const { store } = await renderTabs();

  store.getState().moveTab("/__tabs-unit/a", 1);

  expect(store.getState().tabs.map((tab) => tab.path)).toStrictEqual([
    "/",
    "/__tabs-unit/b",
    "/__tabs-unit/a",
  ]);
  expect(store.getState().notice).toMatchObject({ kind: "moved", position: 3, count: 3 });
});
