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
const C = { path: "/__tabs-store/c", href: "/__tabs-store/c" };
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

it("stops counting a kept draft once the session ends, before its page load starts", async () => {
  const { store, attach, queryClient } = await createStore();
  attach();
  const kept = store.getState().registerDraftForm("form");
  kept?.put(draftOf("Kept draft"));
  kept?.unregister();
  expect(store.getState().hasDrafts()).toBe(true);
  // The browser asks for a leave prompt as the page load starts.
  const counted: boolean[] = [];
  startPageLoad.mockImplementation(() => counted.push(store.getState().hasDrafts()));

  leaveSession(queryClient, "/sign-in");
  expect(counted).toStrictEqual([false]);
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

// A draft as a protected form stores it: changed fields by path and an optional wizard step.
function draftOf(name: string, step?: string) {
  return step === undefined
    ? { fields: new Map([["name", name]]) }
    : { fields: new Map([["name", name]]), step };
}

it("keeps drafts in memory per tab and form key, each taken once by its own form", async () => {
  const { router, store, attach } = await createStore();
  attach();
  const general = store.getState().registerDraftForm("general");
  const notes = store.getState().registerDraftForm("notes");
  general?.put(draftOf("General draft"));
  notes?.put(draftOf("Notes draft", "second"));
  general?.unregister();
  notes?.unregister();
  expect(store.getState().draftPaths).toStrictEqual([A.path]);
  expect(store.getState().hasDrafts()).toBe(true);
  expect([...storage.keys()]).toStrictEqual([TABS_STORAGE_KEY]);
  expect(storage.get(TABS_STORAGE_KEY)).not.toContain("draft");

  await router.navigate({ href: B.href });
  const other = store.getState().registerDraftForm("general");
  expect(other?.path).toBe(B.path);
  expect(other?.take()).toBeUndefined();
  other?.put(draftOf("Other tab"));
  other?.unregister();
  expect([...store.getState().draftPaths].sort()).toStrictEqual([A.path, B.path]);

  await router.navigate({ href: A.href });
  const returning = store.getState().registerDraftForm("notes");
  expect(returning?.take()).toStrictEqual(draftOf("Notes draft", "second"));
  expect(returning?.take()).toBeUndefined();
  returning?.unregister();
  const generalAgain = store.getState().registerDraftForm("general");
  expect(generalAgain?.take()).toStrictEqual(draftOf("General draft"));
  generalAgain?.unregister();
  expect(store.getState().draftPaths).toStrictEqual([B.path]);
});

it("marks a live draft while its form is registered and ignores a page without a tab", async () => {
  const { router, store, attach } = await createStore([A]);
  attach();
  cleanups.push(store.getState().registerTabBar());
  const live = store.getState().registerDraftForm("form");
  live?.setLive(true);
  expect(store.getState().draftPaths).toStrictEqual([A.path]);
  live?.setLive(false);
  expect(store.getState().draftPaths).toStrictEqual([]);
  live?.setLive(true);
  live?.unregister();
  expect(store.getState().draftPaths).toStrictEqual([]);
  expect(store.getState().hasDrafts()).toBe(false);

  // The page has no tab in this session yet, so a draft has nothing to return to.
  await router.navigate({ href: "/__tabs-store/untabbed" });
  const untabbed = store.getState().registerDraftForm("form");
  untabbed?.put(draftOf("Lost"));
  untabbed?.unregister();
  expect(store.getState().draftPaths).toStrictEqual([]);
});

it("counts a live form only while the tab bar shows its open tab, as leaving would retain it", async () => {
  const { router, store, attach } = await createStore([A]);
  attach();
  const live = store.getState().registerDraftForm("form");
  live?.setLive(true);
  // Without a tab bar, as on phones, leaving asks instead: no dot, no unload or sign-out draft.
  expect(store.getState().draftPaths).toStrictEqual([]);
  expect(store.getState().hasDrafts()).toBe(false);
  await expect(store.getState().confirmSignOut()).resolves.toBe(true);
  expect(store.getState().prompt).toBeUndefined();
  expect(store.getState().hasTabBar()).toBe(false);
  const unregisterTabBar = store.getState().registerTabBar();
  expect(store.getState().hasTabBar()).toBe(true);
  expect(store.getState().draftPaths).toStrictEqual([A.path]);
  unregisterTabBar();
  expect(store.getState().hasTabBar()).toBe(false);
  expect(store.getState().draftPaths).toStrictEqual([]);
  live?.unregister();

  // A page whose tab has not opened yet is marked once it opens.
  cleanups.push(store.getState().registerTabBar());
  await router.navigate({ href: C.href });
  const opening = store.getState().registerDraftForm("form");
  opening?.setLive(true);
  expect(store.getState().draftPaths).toStrictEqual([]);
  store.getState().openTab(C);
  expect(store.getState().draftPaths).toStrictEqual([C.path]);
  opening?.unregister();
  expect(store.getState().draftPaths).toStrictEqual([]);
});

it("fails in development when two mounted forms on one tab share a draft key", async () => {
  const { store } = await createStore();
  const first = store.getState().registerDraftForm("form");
  expect(() => store.getState().registerDraftForm("form")).toThrow(
    'Two mounted protected forms on /__tabs-store/a share the draft key "form"',
  );
  expect(store.getState().registerDraftForm("other")).toBeDefined();
  first?.unregister();
  expect(store.getState().registerDraftForm("form")).toBeDefined();
});

it("asks once before closing drafted tabs, keeps everything on Cancel and drops only the closed drafts", async () => {
  const { router, store, attach } = await createStore([A, B, { path: C.path, href: C.href }]);
  attach();
  await router.navigate({ href: B.href });
  const drafted = store.getState().registerDraftForm("form");
  drafted?.put(draftOf("B draft"));
  drafted?.unregister();
  await router.navigate({ href: C.href });
  const other = store.getState().registerDraftForm("form");
  other?.put(draftOf("C draft"));
  other?.unregister();
  await router.navigate({ href: A.href });
  store.getState().reportTitle(A.path, "Alpha");

  const cancelled = store.getState().closeTabs(B.path, "one");
  expect(store.getState().prompt).toStrictEqual({
    kind: "close",
    count: 1,
    titles: [router.options.context.i18n.t("navigation.systemGroup")],
  });
  expect(store.getState().isConfirming()).toBe(true);
  store.getState().answerPrompt(false);
  await cancelled;
  expect(store.getState().prompt).toBeUndefined();
  expect(paths(store.getState().tabs)).toStrictEqual(["/", A.path, B.path, C.path]);
  expect([...store.getState().draftPaths].sort()).toStrictEqual([B.path, C.path]);

  const closing = store.getState().closeTabs(A.path, "others");
  expect(store.getState().prompt).toMatchObject({ kind: "close", count: 2 });
  store.getState().answerPrompt(true);
  await closing;
  expect(paths(store.getState().tabs)).toStrictEqual(["/", A.path]);
  expect(store.getState().draftPaths).toStrictEqual([]);
  expect(store.getState().notice).toMatchObject({ kind: "closed", count: 2 });
});

it("closes tabs without drafts as before, without a prompt", async () => {
  const { store, attach } = await createStore();
  attach();
  await store.getState().closeTabs(B.path, "one");
  expect(store.getState().prompt).toBeUndefined();
  expect(paths(store.getState().tabs)).toStrictEqual(["/", A.path]);
});

it("confirms discarding a background tab's draft before refreshing it, and drops it on Discard", async () => {
  const { router, store, attach } = await createStore();
  attach();
  await router.navigate({ href: B.href });
  const form = store.getState().registerDraftForm("form");
  form?.put(draftOf("B draft"));
  form?.unregister();
  await router.navigate({ href: A.href });
  const navigate = vi.spyOn(router, "navigate");

  const kept = store.getState().refreshTab(B.path);
  expect(store.getState().prompt).toStrictEqual({ kind: "discard" });
  store.getState().answerPrompt(false);
  await kept;
  expect(navigate).not.toHaveBeenCalled();
  expect(store.getState().draftPaths).toStrictEqual([B.path]);
  expect(store.getState().refreshEpoch).toBe(0);

  const refreshing = store.getState().refreshTab(B.path);
  store.getState().answerPrompt(true);
  await refreshing;
  expect(router.state.resolvedLocation?.href).toBe(B.href);
  expect(store.getState().draftPaths).toStrictEqual([]);
  expect(store.getState().refreshEpoch).toBe(1);
});

it("asks before signing out while a draft exists and goes ahead at once without one", async () => {
  const { store, attach } = await createStore();
  attach();
  await expect(store.getState().confirmSignOut()).resolves.toBe(true);
  expect(store.getState().prompt).toBeUndefined();

  cleanups.push(store.getState().registerTabBar());
  const form = store.getState().registerDraftForm("form");
  form?.setLive(true);
  const declined = store.getState().confirmSignOut();
  expect(store.getState().prompt).toStrictEqual({ kind: "signOut", count: 1 });
  store.getState().answerPrompt(false);
  await expect(declined).resolves.toBe(false);
  const accepted = store.getState().confirmSignOut();
  store.getState().answerPrompt(true);
  await expect(accepted).resolves.toBe(true);
});

it("retains only while a tab bar is shown and the navigation keeps the shown tab open", async () => {
  const { router, store } = await createStore();
  const parse = (href: string) => {
    const pathname = new URL(href, "http://localhost").pathname;
    const [, , route] = router.getMatchedRoutes(pathname);
    return { href, pathname, routeId: route?.id ?? "__notFound__", search: {} };
  };
  const target = { kind: "navigation" as const, current: parse(A.href), next: parse(B.href) };
  expect(store.getState().getDeparture(target, undefined)).toStrictEqual({
    canRetain: false,
    isDiscardAccepted: false,
  });
  const unregister = store.getState().registerTabBar();
  expect(store.getState().getDeparture(target, undefined).canRetain).toBe(true);
  expect(store.getState().getDeparture({ kind: "refresh" }, undefined).canRetain).toBe(false);
  expect(
    store.getState().getDeparture({ ...target, next: parse("/sign-in") }, undefined).canRetain,
  ).toBe(false);
  unregister();
  expect(store.getState().getDeparture(target, undefined).canRetain).toBe(false);
});
