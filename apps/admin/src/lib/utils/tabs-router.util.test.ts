import { createMemoryHistory, createRoute } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  getAccountCacheIdentity,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { appearanceSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { getCommittedPage, resolvePageTab } from "./tabs-router.util.ts";
import { readTabsCache, writeTabsCache } from "./tabs-storage.util.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "tabs@example.test",
  name: "Tabs",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  appearance: appearanceSchema.parse({}),
  locale: "en",
  permissions: [],
};
const routers: ReturnType<typeof getRouter>[] = [];
const routeCleanups: (() => void)[] = [];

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
  for (const router of routers.splice(0)) {
    router.options.context.queryClient.clear();
  }
  for (const cleanup of routeCleanups.splice(0).reverse()) {
    cleanup();
  }
  vi.unstubAllGlobals();
});

// Use the application's actual router, account cache and RPC client; history alone is in memory.
function createTabsRouter(href = "/", authenticated = true) {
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
  const excludedPage = createRoute({
    getParentRoute: () => app,
    path: "__tabs-unit/no-tab",
    staticData: { title: "navigation.systemGroup", tab: false },
  });
  // Real test routes preserve ordinary-page coverage without making the production 404 eligible.
  app.addChildren([...Object.values(children), page, excludedPage]);
  routeCleanups.push(() => app.addChildren(children));
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: [href] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  if (authenticated) {
    setCachedAccount(router.options.context.queryClient, ACCOUNT);
  }
  routers.push(router);
  return router;
}

it("resolves restored titles through public matches without a loader or account request", () => {
  const router = createTabsRouter();
  const fetch = vi.spyOn(globalThis, "fetch");
  expect(resolvePageTab(router, "/?view=last")).toStrictEqual({
    tab: { path: "/", href: "/?view=last" },
    titleKey: "navigation.home",
  });
  expect(resolvePageTab(router, "/__tabs-unit/a?page=2#row")).toStrictEqual({
    tab: { path: "/__tabs-unit/a", href: "/__tabs-unit/a?page=2#row" },
    titleKey: "navigation.systemGroup",
  });
  const invalid = [
    "/sign-in",
    "/password-setup",
    "/api",
    "/api/rpc/account/me",
    "//outside.test",
    "https://outside.test",
  ];
  expect(invalid).toHaveLength(6);
  for (const href of invalid) {
    expect(resolvePageTab(router, href)).toBeUndefined();
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("excludes explicitly opted-out pages and the production 404 from registration and restoration", async () => {
  const router = createTabsRouter();
  await router.load();
  expect(getCommittedPage(router.state)?.titleKey).toBe("navigation.home");
  const excluded = ["/__tabs-unit/no-tab?view=last#row", "/__tabs-missing/a?page=2#row"];
  expect(excluded).toHaveLength(2);
  for (const href of excluded) {
    await router.navigate({ href });
    expect(router.state.matches.every((match) => match.status === "success")).toBe(true);
    expect(router.state.resolvedLocation?.href).toBe(href);
    expect(router.state.matches.at(-1)?.staticData.tab).toBe(false);
    expect(getCommittedPage(router.state)).toBeUndefined();
    expect(resolvePageTab(router, href)).toBeUndefined();
  }
});

it("waits for the first committed page and keeps preloads out of the projection", async () => {
  const router = createTabsRouter("/__tabs-unit/a?page=2#row", false);
  const response = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const loading = router.load();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(getCommittedPage(router.state)).toBeUndefined();
  response.resolve(Response.json({ json: ACCOUNT }));
  await loading;
  expect(getCommittedPage(router.state)?.tab).toStrictEqual({
    path: "/__tabs-unit/a",
    href: "/__tabs-unit/a?page=2#row",
  });
  // This public runtime route is not part of the generated route tree's literal path union.
  const preloadPath: string = "/__tabs-unit/preloaded";
  const preloaded = await router.preloadRoute({ to: preloadPath });
  expect(preloaded?.at(-1)?.pathname).toBe("/__tabs-unit/preloaded");
  expect(preloaded?.at(-1)?.routeId).toBe("/_app/__tabs-unit/$");
  expect(getCommittedPage(router.state)?.tab.path).toBe("/__tabs-unit/a");
  await router.navigate({ href: "/__tabs-unit/a?page=3#next" });
  expect(getCommittedPage(router.state)?.tab).toStrictEqual({
    path: "/__tabs-unit/a",
    href: "/__tabs-unit/a?page=3#next",
  });
});

it("does not publish a superseded slow navigation when a later page wins", async () => {
  const router = createTabsRouter("/__tabs-unit/a");
  await router.load();
  removeCachedAccount(router.options.context.queryClient);
  const response = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const committedPaths: string[] = [];
  const unsubscribe = router.subscribe("onResolved", () => {
    const page = getCommittedPage(router.state);
    if (page) {
      committedPaths.push(page.tab.path);
    }
  });
  const slow = router.navigate({ href: "/__tabs-unit/b" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(getCommittedPage(router.state)).toBeUndefined();
  const latest = router.navigate({ href: "/__tabs-unit/c" });
  response.resolve(Response.json({ json: ACCOUNT }));
  await Promise.all([slow, latest]);
  expect(getCommittedPage(router.state)?.tab.path).toBe("/__tabs-unit/c");
  expect(committedPaths).toStrictEqual(["/__tabs-unit/c"]);
  unsubscribe();
});

it("does not register a failed account load as a successful deep-link page", async () => {
  const router = createTabsRouter("/__tabs-unit/error", false);
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(
      {
        json: {
          defined: false,
          code: "INTERNAL_SERVER_ERROR",
          message: "INTERNAL_SERVER_ERROR",
          data: { tenon: TENON_ERRORS.INTERNAL_SERVER_ERROR },
        },
      },
      { status: 500 },
    ),
  );
  await router.load();
  expect(router.state.matches.some((match) => match.status === "error")).toBe(true);
  expect(getCommittedPage(router.state)).toBeUndefined();
});

it("does not turn the API namespace or malformed saved encodings into application tabs", async () => {
  const router = createTabsRouter("/api/__tabs-unit");
  await router.load();
  expect(getCommittedPage(router.state)).toBeUndefined();
  expect(resolvePageTab(router, "/%E0%A4%A")).toBeUndefined();
  expect(resolvePageTab(router, "/%zz")).toBeUndefined();
});

it("shares a scroll key for repeat href visits while distinguishing search and hash", async () => {
  const router = createTabsRouter("/__tabs-unit/a?page=1#first");
  await router.load();
  const first = router.state.resolvedLocation;
  if (!first) {
    throw new Error("Expected a resolved location");
  }
  const firstKey = router.options.getScrollRestorationKey?.(first);
  await router.navigate({ href: "/__tabs-unit/b" });
  await router.navigate({ href: "/__tabs-unit/a?page=1#first" });
  const repeated = router.state.resolvedLocation;
  if (!repeated) {
    throw new Error("Expected a repeated resolved location");
  }
  expect(router.options.getScrollRestorationKey?.(repeated)).toBe(firstKey);
  await router.navigate({ href: "/__tabs-unit/a?page=2#second" });
  const changed = router.state.resolvedLocation;
  if (!changed) {
    throw new Error("Expected a changed resolved location");
  }
  expect(router.options.getScrollRestorationKey?.(changed)).toBe("/__tabs-unit/a?page=2#second");
  expect(router.options.getScrollRestorationKey?.(changed)).not.toBe(firstKey);
});

it("restores committed encoded and trailing-slash addresses without losing their Router identity", async () => {
  const router = createTabsRouter();
  await router.load();
  const addresses = [
    "/__tabs-unit/a%20b?page=2#row",
    "/__tabs-unit/%E4%B8%AD%E6%96%87",
    "/__tabs-unit/a/",
    "/__tabs-unit/a%2Fb",
  ];
  expect(addresses).toHaveLength(4);
  for (const href of addresses) {
    await router.navigate({ href });
    const page = getCommittedPage(router.state);
    if (!page) {
      throw new Error("Expected a committed application page");
    }
    writeTabsCache(ACCOUNT.id, [page.tab]);
    expect(readTabsCache(ACCOUNT.id)).toStrictEqual([page.tab]);
    expect(resolvePageTab(router, page.tab.href)?.tab).toStrictEqual(page.tab);
  }
});

it("retires tabs and the query identity even when the same account signs in again", () => {
  const router = createTabsRouter();
  const queryClient = router.options.context.queryClient;
  const before = getAccountCacheIdentity(queryClient);
  writeTabsCache(ACCOUNT.id, [
    { path: "/", href: "/" },
    { path: "/a", href: "/a" },
  ]);
  setCachedAccount(queryClient, { ...ACCOUNT, locale: "zh-CN" });
  expect(getAccountCacheIdentity(queryClient)).toBe(before);
  expect(readTabsCache(ACCOUNT.id)).toHaveLength(2);
  removeCachedAccount(queryClient);
  expect(readTabsCache(ACCOUNT.id)).toStrictEqual([]);
  expect(getAccountCacheIdentity(queryClient)).toBeUndefined();
  setCachedAccount(queryClient, ACCOUNT);
  expect(getAccountCacheIdentity(queryClient)).not.toBe(before);
  expect(readTabsCache(ACCOUNT.id)).toStrictEqual([]);
});

it("keeps an action's public history marker out of later ordinary navigation", async () => {
  const router = createTabsRouter("/__tabs-unit/a");
  await router.load();
  await router.navigate({ href: "/__tabs-unit/b", state: { tabNavigationId: "tab-action" } });
  expect(router.state.resolvedLocation?.state.tabNavigationId).toBe("tab-action");
  await router.navigate({ href: "/__tabs-unit/a" });
  expect(router.state.resolvedLocation?.state.tabNavigationId).toBeUndefined();
  expect(getCommittedPage(router.state)?.tab.path).toBe("/__tabs-unit/a");
});
