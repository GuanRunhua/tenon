// @vitest-environment jsdom
import { QueryObserver } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createMemoryHistory,
  createRoute,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { usePageGuardScope } from "#/hooks/use-page-guard.ts";
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { invalidateAccountSessions } from "#/lib/apis/account/get-sessions.api.ts";
import { getTwoFactorStatusQueryOptions } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { startPageLoad } from "#/lib/utils/page-load.util.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, VALIDATION_RULES } from "@tenon/exceptions";

import { Route } from "./index.tsx";

// jsdom does not implement document navigation; session ends are observed as requested page loads.
vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));

const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Before",
  email: "profile@example.test",
  lastSignInAt: "2026-10-14T00:00:00Z",
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en" as const,
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
let root: ReturnType<typeof createRoot> | undefined;
const cleanups: (() => void)[] = [];
const routers: ReturnType<typeof getRouter>[] = [];
const resizeCallbacks: (() => void)[] = [];
let tabs: ReturnType<typeof usePageTabsStore> | undefined;
let guard: PageGuardScope | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  for (const router of routers.splice(0)) {
    router.options.context.queryClient.clear();
  }
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  document.body.replaceChildren();
  resizeCallbacks.length = 0;
  tabs = undefined;
  guard = undefined;
  vi.mocked(startPageLoad).mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const CURRENT_DEVICE = {
  id: "019a17e4-3c4b-7000-8000-000000000020",
  userAgent: "Mozilla/5.0 (Macintosh) Chrome/130 Safari/537",
  ipAddress: "127.0.0.1",
  createdAt: "2026-10-12T00:00:00Z",
  lastActiveAt: "2026-10-14T00:00:00Z",
  isCurrent: true,
};
const OTHER_DEVICE = {
  ...CURRENT_DEVICE,
  id: "019a17e4-3c4b-7000-8000-000000000021",
  isCurrent: false,
};
async function mount(
  width = 900,
  href = "/account?section=profile",
  items: (typeof CURRENT_DEVICE)[] = [],
  useBrowserHistory = false,
  activity?: (options?: RequestInit) => Promise<Response>,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(() => callback([], this));
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const scrollBy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollBy");
  const scrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTo");
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value() {} });
  cleanups.push(() => {
    if (scrollTo) {
      Object.defineProperty(HTMLElement.prototype, "scrollTo", scrollTo);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
    }
  });
  Object.defineProperty(HTMLElement.prototype, "scrollBy", { configurable: true, value() {} });
  cleanups.push(() => {
    if (scrollBy) {
      Object.defineProperty(HTMLElement.prototype, "scrollBy", scrollBy);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollBy");
    }
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, width, 600),
  );
  const Component = Route.options.component;
  if (!Component) {
    throw new Error("Expected account route component");
  }
  const CapturePage = () => {
    const store = usePageTabsStore();
    const scope = usePageGuardScope();
    useEffect(() => {
      tabs = store;
      guard = scope;
    }, [store, scope]);
    return <Component />;
  };
  Route.update({ component: CapturePage });
  cleanups.push(() => Route.update({ component: Component }));
  const router = getRouter();
  routers.push(router);
  const history = useBrowserHistory
    ? createBrowserHistory()
    : createMemoryHistory({ initialEntries: ["/", href] });
  if (useBrowserHistory) {
    history.replace("/");
    history.flush();
    history.push(href);
    history.flush();
    cleanups.push(() => history.destroy());
  }
  router.update({
    context: router.options.context,
    history,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, ACCOUNT);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (url === "/api/rpc/account/updateProfile") {
      return Response.json({ json: { ...ACCOUNT, name: "Confirmed" } });
    }
    if (url === "/api/rpc/account/me") {
      return Response.json({ json: { ...ACCOUNT, name: "Confirmed" } });
    }
    if (url === "/api/rpc/account/listSecurityActivity") {
      return activity
        ? activity(options)
        : Response.json({
            json: {
              items: [],
              pagination: {
                pageSize: 20,
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: null,
                endCursor: null,
              },
            },
          });
    }
    if (url === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items } });
    }
    if (url === "/api/rpc/account/getTwoFactorStatus") {
      return Response.json({
        json: { twoFactorEnabled: false, hasAuthenticator: false, backupCodesRemaining: 0 },
      });
    }
    if (url === "/api/rpc/account/signInOptions") {
      return Response.json({ json: { canResetPassword: false, canUseEmailCode: true } });
    }
    if (url === "/api/rpc/account/listPasskeys") {
      return Response.json({ json: { items: [] } });
    }
    throw new Error("Unexpected request");
  });
  await router.load();
  root = createRoot(document);
  await act(async () => root?.render(<RouterProvider router={router} />));
  await vi.waitFor(() => expect(document.querySelector("h1")?.textContent).toBe("My account"));
  return router;
}

async function changeName(value: string) {
  const input = document.querySelector<HTMLInputElement>('input[name="name"]');
  if (!input) {
    throw new Error("Expected Profile input");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

it("owns a titled account tab and validated sections without a sidebar entry", () => {
  expect(Route.options.staticData).toMatchObject({
    title: "navigation.account",
    ns: ["account", "audit-log"],
  });
  expect(Route.options.staticData).not.toHaveProperty("nav");
});

function button(label: string) {
  const result = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent === label,
  );
  if (!result) {
    throw new Error(`Expected ${label}`);
  }
  return result;
}
// Tab identity comes from the committed Router match, which retains the index route's trailing slash.
function getAccountTabPath() {
  const tab = tabs?.getState().tabs.find((entry) => entry.href.startsWith("/account"));
  if (!tab) {
    throw new Error("Expected the actual registered account tab");
  }
  return tab.path;
}

it("cancels the actual active-tab refresh before invalidation and remount", async () => {
  const router = await mount();
  await changeName("Keep this draft");
  if (!tabs) {
    throw new Error("Expected mounted session tabs");
  }
  const store = tabs;
  const path = store.getState().tabs.find((tab) => tab.href.startsWith("/account"))?.path;
  if (!path) {
    throw new Error("Expected registered account tab");
  }
  const epoch = store.getState().refreshEpoch;
  const invalidate = vi.spyOn(router, "invalidate");
  let refreshing: Promise<void> | undefined;
  await act(async () => {
    refreshing = store.getState().refreshTab(path);
  });
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  await act(async () => button("Keep editing").click());
  await refreshing;
  expect(invalidate).not.toHaveBeenCalled();
  expect(store.getState().refreshEpoch).toBe(epoch);
  expect(document.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe(
    "Keep this draft",
  );

  let accepted: Promise<void> | undefined;
  await act(async () => {
    accepted = store.getState().refreshTab(path);
  });
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  await act(async () => button("Discard").click());
  await act(async () => accepted);
  expect(store.getState().refreshEpoch).toBe(epoch + 1);
  expect(invalidate).toHaveBeenCalledOnce();
});

// The migrated owner keeps the actual account route's raw Router search semantics.
it.each([900, 390])(
  "retains dirty Profile through harmless parsed search/hash changes at width %s",
  async (width) => {
    const router = await mount(width);
    const input = await changeName("Harmless draft");
    await act(async () =>
      router.navigate({ href: "/account?section=%22profile%22&marker=kept#profile-anchor" }),
    );
    expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
    expect(document.querySelector('input[name="name"]')).toBe(input);
    expect(input.value).toBe("Harmless draft");
    if (width === 900) {
      await act(async () => router.navigate({ href: "/account?marker=still-kept#other-anchor" }));
    }
    expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
    expect(input.value).toBe("Harmless draft");
    void router.navigate({
      href: width === 390 ? "/account?marker=kept" : "/account?section=security",
    });
    await vi.waitFor(() =>
      expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
    );
    await act(async () => button("Keep editing").click());
    expect(input.value).toBe("Harmless draft");
    expect(router.history.location.href).toContain(
      width === 390 ? "section=" : "marker=still-kept",
    );
  },
);

it("retires actual Profile navigation when compact eligibility changes during a cooperative policy", async () => {
  const router = await mount(900);
  const input = await changeName("Retained across compact change");
  if (!guard) {
    throw new Error("Expected actual shared guard");
  }
  const scope = guard;
  const entered = Promise.withResolvers<AbortSignal>();
  const release = Promise.withResolvers<boolean>();
  cleanups.push(
    scope.registerPolicy(async (_target, signal) => {
      entered.resolve(signal);
      return release.promise;
    }),
  );
  await act(async () => router.history.push("/account"));
  const signal = await entered.promise;
  expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
  expect(router.history.location.href).toBe("/account?section=profile");
  await act(async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 390, 600),
    );
    const notifications = [...resizeCallbacks];
    for (const notify of notifications) {
      notify();
    }
  });
  try {
    expect(signal.aborted).toBe(true);
  } finally {
    await act(async () => release.resolve(true));
  }
  await vi.waitFor(() => expect(scope.isSealed()).toBe(false));
  expect(router.history.location.href).toBe("/account?section=profile");
  expect(router.state.resolvedLocation?.href).toBe("/account?section=profile");
  expect(document.querySelector('input[name="name"]')).toBe(input);
  expect(input.value).toBe("Retained across compact change");
  expect(scope.hasProtection()).toBe(true);
});

it("protects raw duplicate section search before route validation and preserves native edit-and-revert dirty semantics", async () => {
  const router = await mount();
  await changeName("Temporary");
  const input = await changeName("Before");
  await act(async () => router.history.push("/account?section=profile&section=security"));
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
  );
  await act(async () => button("Keep editing").click());
  expect(router.history.location.href).toBe("/account?section=profile");
  expect(input.value).toBe("Before");
  expect(button("Save").disabled).toBe(false);
});

it("refuses actual Profile departure, refresh and duplicate semantic submits while the native write is pending", async () => {
  const router = await mount();
  await changeName("Pending draft");
  const answer = Promise.withResolvers<Response>();
  const original = vi.mocked(fetch).getMockImplementation();
  if (!original || !tabs) {
    throw new Error("Expected account transport and tabs");
  }
  const store = tabs;
  let writes = 0;
  vi.mocked(fetch).mockImplementation((url, options) => {
    if (url === "/api/rpc/account/updateProfile") {
      writes++;
      return answer.promise;
    }
    return original(url, options);
  });
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(writes).toBe(1));
  const epoch = store.getState().refreshEpoch;
  const invalidate = vi.spyOn(router, "invalidate");
  void router.navigate({ href: "/account?section=security" });
  await act(async () => store.getState().refreshTab(getAccountTabPath()));
  const form = document.querySelector('input[name="name"]')?.closest("form");
  if (!form) {
    throw new Error("Expected actual Profile form");
  }
  await act(async () => {
    form.requestSubmit();
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(writes).toBe(1);
  expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
  expect(router.history.location.href).toBe("/account?section=profile");
  expect(invalidate).not.toHaveBeenCalled();
  expect(store.getState().refreshEpoch).toBe(epoch);
  await act(async () =>
    answer.resolve(Response.json({ json: { ...ACCOUNT, name: "Pending draft" } })),
  );
  await vi.waitFor(() => expect(document.body.textContent).toContain("Saved"));
});

it("preserves actual Profile values until every cooperative policy accepts and reports a rejected policy", async () => {
  const router = await mount();
  const input = await changeName("Retained after policy failure");
  if (!guard) {
    throw new Error("Expected actual guard provider");
  }
  const scope = guard;
  const entered = Promise.withResolvers<void>();
  const decision = Promise.withResolvers<boolean>();
  const failure = new Error("Policy unavailable");
  cleanups.push(
    scope.registerPolicy(async () => {
      entered.resolve();
      return decision.promise;
    }),
  );
  const showFailure = vi.spyOn(message, "error");
  void router.navigate({ href: "/account?section=security" });
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
  );
  expect(document.querySelectorAll('[role="alertdialog"][data-open]')).toHaveLength(1);
  await act(async () => button("Discard").click());
  await entered.promise;
  expect(input.value).toBe("Retained after policy failure");
  await act(async () => decision.reject(failure));
  await vi.waitFor(() => expect(showFailure).toHaveBeenCalledOnce());
  expect(scope.store.getState().policyFailure).toBe(failure);
  expect(router.history.location.href).toBe("/account?section=profile");
  expect(input.value).toBe("Retained after policy failure");
  expect(scope.isSealed()).toBe(false);
});

it("keeps actual Profile semantic entries sealed while an accepted destination loader is held", async () => {
  const app = Object.values(routeTree.children ?? {}).find((route) => route.options.id === "/_app");
  const children = app?.children;
  if (!app || !children) {
    throw new Error("Expected application routes");
  }
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const destination = createRoute({
    getParentRoute: () => app,
    path: "__profile-held",
    staticData: { title: "navigation.home" },
    loader: async () => {
      entered.resolve();
      await release.promise;
    },
    component: () => <p>Held destination</p>,
  });
  app.addChildren([...Object.values(children), destination]);
  cleanups.push(() => app.addChildren(children));
  const router = await mount();
  await changeName("Leaving draft");
  if (!guard) {
    throw new Error("Expected actual guard");
  }
  const scope = guard;
  const requests = vi.mocked(fetch);
  const input = document.querySelector<HTMLInputElement>('input[name="name"]');
  const form = input?.closest("form");
  const save = button("Save");
  if (!input || !form) {
    throw new Error("Expected actual Profile semantic entries");
  }
  let navigation: Promise<void> | undefined;
  await act(async () => {
    navigation = router.navigate({ href: "/__profile-held" });
  });
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
  );
  act(() => button("Discard").click());
  await entered.promise;
  try {
    expect(scope.isSealed()).toBe(true);
    expect(input.matches(":disabled")).toBe(true);
    const writesBefore = requests.mock.calls.filter(
      ([url]) => url === "/api/rpc/account/updateProfile",
    ).length;
    await act(async () => {
      save.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      form.requestSubmit();
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        input,
        "Forbidden sealed edit",
      );
      input.dispatchEvent(new Event("input", { bubbles: true }));
      setCachedAccount(router.options.context.queryClient, {
        ...ACCOUNT,
        preferences: { ...ACCOUNT.preferences, themeMode: "dark" },
      });
    });
    expect(
      requests.mock.calls.filter(([url]) => url === "/api/rpc/account/updateProfile"),
    ).toHaveLength(writesBefore);
    expect(input.value).toBe("Before");
  } finally {
    await act(async () => {
      release.resolve();
      await navigation;
    });
  }
  expect(scope.isSealed()).toBe(false);
});

it("holds actual refreshed Profile through epoch remount and active Query refetch", async () => {
  const router = await mount();
  await changeName("Refresh draft");
  if (!tabs || !guard) {
    throw new Error("Expected actual protection owners");
  }
  const store = tabs;
  const scope = guard;
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<string>();
  const observer = new QueryObserver(router.options.context.queryClient, {
    queryKey: ["held-profile-refresh"],
    initialData: "Before refresh",
    staleTime: Infinity,
    queryFn: () => {
      entered.resolve();
      return release.promise;
    },
  });
  const unsubscribe = observer.subscribe(() => {});
  cleanups.push(unsubscribe);
  const oldInput = document.querySelector('input[name="name"]');
  let refreshing: Promise<void> | undefined;
  await act(async () => {
    refreshing = store.getState().refreshTab(getAccountTabPath());
  });
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
  );
  act(() => button("Discard").click());
  await entered.promise;
  try {
    const input = document.querySelector<HTMLInputElement>('input[name="name"]');
    const form = input?.closest("form");
    if (!input || !form) {
      throw new Error("Expected remounted Profile form");
    }
    expect(input).not.toBe(oldInput);
    expect(scope.isSealed()).toBe(true);
    expect(input.matches(":disabled")).toBe(true);
    const unregister = scope.registerPolicy(async () => true);
    unregister();
    expect(scope.isSealed()).toBe(true);
    const before = vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => url === "/api/rpc/account/updateProfile").length;
    await act(async () => form.requestSubmit());
    expect(
      vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/rpc/account/updateProfile"),
    ).toHaveLength(before);
  } finally {
    await act(async () => {
      release.resolve("After refresh");
      await refreshing;
    });
  }
  expect(scope.isSealed()).toBe(false);
});

it("releases actual accepted Back and Forward transitions without reviving discarded Profile values", async () => {
  const router = await mount(900, "/account?section=profile", [], true);
  await changeName("History draft");
  const scope = guard;
  await act(async () => router.history.back());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).not.toBeNull(),
  );
  await act(async () => button("Discard").click());
  await vi.waitFor(() => expect(router.state.resolvedLocation?.pathname).toBe("/"));
  expect(scope?.isSealed()).toBe(false);
  await act(async () => router.history.forward());
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull());
  expect(document.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe("Before");
  expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
  expect(scope?.isSealed()).toBe(false);
});

it("uses the phone section list and confirms Back before discarding Profile", async () => {
  const consoleError = vi.spyOn(console, "error");
  const router = await mount(390);
  expect(consoleError.mock.calls.flat().join("\n")).not.toContain("expected a native <button>");
  await changeName("Phone draft");
  const back = [...document.querySelectorAll<HTMLAnchorElement>("a")].find(
    (element) =>
      element.textContent === "My account" && element.getAttribute("href") === "/account",
  );
  if (!back) {
    throw new Error("Expected phone Back link");
  }
  await act(async () => back.click());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  await act(async () => button("Discard").click());
  await vi.waitFor(() => expect(router.state.location.search.section).toBeUndefined());
  const nav = document.querySelector('nav[aria-label="Account sections"]');
  expect(nav?.hasAttribute("hidden")).toBe(false);
  expect(consoleError.mock.calls.flat().join("\n")).not.toContain("expected a native <button>");
});

it("protects the current device and acknowledges sign-out once even if the ensuing list read fails", async () => {
  await mount(900, "/account?section=devices", [CURRENT_DEVICE, OTHER_DEVICE]);
  await vi.waitFor(() => expect(document.body.textContent).toContain("This device"));
  expect(document.querySelector('[data-current-device="true"] button')).toBeNull();
  let writes = 0;
  let canRead = false;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (url === "/api/rpc/account/revokeOtherSessions") {
      writes++;
      return new Response(null);
    }
    if (url === "/api/rpc/account/listSessions") {
      if (!canRead) {
        throw new TypeError("offline");
      }
      return Response.json({ json: { items: [CURRENT_DEVICE] } });
    }
    throw new Error("Unexpected device request");
  });
  await act(async () => button("Sign out other devices").click());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  await act(async () => button("Cancel").click());
  expect(writes).toBe(0);
  await act(async () => button("Sign out other devices").click());
  const success = vi.spyOn(message, "success");
  await act(async () => {
    const dialog = document.querySelector('[role="alertdialog"]');
    const confirm = [...(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
      (element) => element.textContent === "Sign out other devices",
    );
    confirm?.click();
  });
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Sign-out completed. Refresh the devices"),
  );
  expect(success).toHaveBeenCalledWith("Signed out all other devices");
  expect(writes).toBe(1);
  expect(button("Sign out other devices").disabled).toBe(true);
  canRead = true;
  await act(async () => button("Try again").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).not.toContain("Sign-out completed. Refresh the devices"),
  );
  expect(button("Sign out other devices").disabled).toBe(true);
  expect(writes).toBe(1);
});

it("names the signed-out device in the shared success message", async () => {
  await mount(900, "/account?section=devices", [CURRENT_DEVICE, OTHER_DEVICE]);
  await vi.waitFor(() => expect(document.body.textContent).toContain("This device"));
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (url === "/api/rpc/account/revokeSession") {
      return new Response(null);
    }
    if (url === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items: [CURRENT_DEVICE] } });
    }
    throw new Error("Unexpected device request");
  });
  const success = vi.spyOn(message, "success");
  await act(async () => button("Sign out").click());
  await act(async () => {
    const dialog = document.querySelector('[role="alertdialog"]');
    const confirm = [...(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
      (control) => control.textContent === "Sign out",
    );
    confirm?.click();
  });
  await vi.waitFor(() => expect(success).toHaveBeenCalledWith("Signed out Chrome · macOS"));
  await vi.waitFor(() =>
    expect(document.querySelector('[data-current-device="false"]')).toBeNull(),
  );
});

it("keeps uncertain device-revoke recovery on the pane after Cancel without another write", async () => {
  const router = await mount(900, "/account?section=devices", [CURRENT_DEVICE, OTHER_DEVICE]);
  await vi.waitFor(() => expect(document.body.textContent).toContain("This device"));
  let writes = 0;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (url === "/api/rpc/account/revokeSession") {
      writes++;
      throw new TypeError("offline");
    }
    if (url === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items: [CURRENT_DEVICE, OTHER_DEVICE] } });
    }
    throw new Error("Unexpected device request");
  });
  await act(async () => button("Sign out").click());
  const dialog = document.querySelector('[role="alertdialog"]');
  expect(dialog?.textContent).toContain("Sign out Chrome · macOS?");
  expect(dialog?.textContent).toContain("This device stays signed in.");
  const confirm = [...(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (control) => control.textContent === "Sign out",
  );
  if (!confirm) {
    throw new Error("Expected actual single-device confirmation");
  }
  await act(async () => confirm.click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(
      "We could not confirm the result",
    ),
  );
  await act(async () => button("Cancel").click());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
  const pane = document.querySelector("main");
  expect(pane?.textContent).toContain("We could not confirm the result");
  expect(
    [...(pane?.querySelectorAll<HTMLButtonElement>("button") ?? [])].some(
      (control) => control.textContent === "Reload page",
    ),
  ).toBe(true);
  expect(button("Sign out").disabled).toBe(true);
  expect(button("Sign out other devices").disabled).toBe(true);
  await act(async () => invalidateAccountSessions(router.options.context.queryClient));
  expect(pane?.textContent).toContain("We could not confirm the result");
  await act(async () => {
    button("Sign out").click();
    button("Sign out other devices").click();
  });
  expect(writes).toBe(1);
});

it("blocks an open device confirmation after a failed background read and restores controls through read-only recovery", async () => {
  const router = await mount(900, "/account?section=devices", [CURRENT_DEVICE, OTHER_DEVICE]);
  await vi.waitFor(() => expect(document.body.textContent).toContain("This device"));
  let readsFail = true;
  let writes = 0;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (url === "/api/rpc/account/listSessions") {
      if (readsFail) {
        throw new TypeError("offline");
      }
      return Response.json({ json: { items: [CURRENT_DEVICE, OTHER_DEVICE] } });
    }
    if (url === "/api/rpc/account/revokeOtherSessions") {
      writes++;
      return new Response(null);
    }
    throw new Error("Unexpected device request");
  });
  await act(async () => button("Sign out other devices").click());
  const dialog = document.querySelector('[role="alertdialog"]');
  const confirm = [...(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (control) => control.textContent === "Sign out other devices",
  );
  if (!confirm) {
    throw new Error("Expected actual device confirmation");
  }
  await act(async () => invalidateAccountSessions(router.options.context.queryClient));
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Devices could not be refreshed"),
  );
  const wasDisabled = confirm.disabled;
  await act(async () => confirm.click());
  expect({ writes, wasDisabled }).toStrictEqual({ writes: 0, wasDisabled: true });
  await act(async () => button("Cancel").click());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
  readsFail = false;
  await act(async () => button("Try again").click());
  await vi.waitFor(() => expect(button("Sign out other devices").disabled).toBe(false));
  expect(writes).toBe(0);
  expect(document.querySelector('[data-current-device="true"] button')).toBeNull();
});

it("keeps a dirty draft on background account updates and canceled section navigation; save refreshes live presentation", async () => {
  const router = await mount();
  // The relative last sign-in keeps the recorded date in its hover title, whatever today is.
  expect(
    document.querySelector('time[datetime="2026-10-14T00:00:00.000Z"]')?.getAttribute("title"),
  ).toMatch(/^Oct 14, 2026, /);
  const input = await changeName("Local draft");
  expect(input.required).toBe(true);
  input.focus();
  await act(async () =>
    setCachedAccount(router.options.context.queryClient, {
      ...ACCOUNT,
      preferences: { ...ACCOUNT.preferences, themeMode: "dark" },
    }),
  );
  expect(input.value).toBe("Local draft");
  expect(document.activeElement).toBe(input);
  const pending = router.navigate({ to: "/account", search: { section: "security" } });
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  const keep = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Keep editing",
  );
  if (!keep) {
    throw new Error("Expected keep-editing action");
  }
  await act(async () => keep.click());
  void pending;
  expect(router.state.location.search).toMatchObject({ section: "profile" });
  expect(input.value).toBe("Local draft");
  await changeName("Confirmed");
  const save = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Save",
  );
  if (!save) {
    throw new Error("Expected Save");
  }
  await act(async () => save.click());
  await vi.waitFor(() =>
    expect(getCachedAccount(router.options.context.queryClient)?.name).toBe("Confirmed"),
  );
  await act(async () => router.navigate({ to: "/" }));
  await vi.waitFor(() => expect(document.body.textContent).toContain("Confirmed"));
  const menu = document.querySelector<HTMLButtonElement>('button[aria-label="Account"]');
  if (!menu) {
    throw new Error("Expected actual header Account menu");
  }
  await act(async () => menu.click());
  const entry = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent === "My account",
  );
  if (!entry) {
    throw new Error("Expected My account header entry");
  }
  expect(document.querySelector('[role="menu"]')?.textContent).toContain("Confirmed");
  await act(async () => entry.click());
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull());
  expect(tabs?.getState().tabs.filter((tab) => tab.href.startsWith("/account"))).toHaveLength(1);
});

it("protects native beforeunload through the actual browser history while Profile is dirty", async () => {
  const router = await mount(900, "/account?section=profile", [], true);
  await changeName("Unsaved browser draft");
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  await act(async () => router.history.back());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  await act(async () => button("Keep editing").click());
  expect(document.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe(
    "Unsaved browser draft",
  );
});

// Native Auth requests carry an absolute URL; RPC requests use the relative proxy path.
function getRequestPath(url: RequestInfo | URL) {
  return new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
}

async function openAccountMenu() {
  const menu = document.querySelector<HTMLButtonElement>('button[aria-label="Account"]');
  if (!menu) {
    throw new Error("Expected actual header Account menu");
  }
  await act(async () => menu.click());
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
}

function menuItem(label: string) {
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (element) => element.textContent === label,
  );
  if (!item) {
    throw new Error(`Expected ${label} menu item`);
  }
  return item;
}

function promptButton(label: string) {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"][data-open] button'),
  ].find((element) => element.textContent === label);
  if (!button) {
    throw new Error(`Expected the sign-out prompt's ${label}`);
  }
  return button;
}

// A draft kept with the shown tab, as a protected page form stores it when its page is left.
async function keepTabDraft() {
  const kept = tabs?.getState().registerDraftForm("kept");
  await act(async () => {
    kept?.put({ fields: new Map([["name", "Kept draft"]]) });
    kept?.unregister();
  });
}

it("signs out a dirty Profile with one sign-in page load, clearing tabs and appearance without a leave prompt", async () => {
  const router = await mount(900, "/account?section=profile", [], true);
  await changeName("Unsaved before sign-out");
  const ordinaryUnload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(ordinaryUnload);
  expect(ordinaryUnload.defaultPrevented).toBe(true);
  expect(guard?.hasProtection()).toBe(true);
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).not.toBeNull();
  expect(getAppearanceSnapshot()).toMatchObject({ accountId: ACCOUNT.id, canSave: true });
  const prompts: boolean[] = [];
  vi.mocked(startPageLoad).mockImplementation(() => {
    // The browser asks beforeunload listeners as the document load starts.
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    prompts.push(unload.defaultPrevented);
  });
  const signOuts: string[] = [];
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = getRequestPath(url);
    if (path === "/api/auth/sign-out") {
      signOuts.push(path);
      return Response.json({ success: true });
    }
    throw new Error("Unexpected request");
  });

  await openAccountMenu();
  await act(async () => menuItem("Sign out").click());

  await vi.waitFor(() => expect(startPageLoad).toHaveBeenCalled());
  expect(vi.mocked(startPageLoad).mock.calls).toStrictEqual([["/sign-in"]]);
  expect(signOuts).toHaveLength(1);
  expect(prompts).toStrictEqual([false]);
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).toBeNull();
  expect(getAppearanceSnapshot()).toMatchObject({ accountId: null, canSave: false });
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  expect(guard?.hasProtection()).toBe(false);
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(router.state.location.pathname).toBe("/account");
});

it("asks before signing out while a page tab holds a draft, and Cancel keeps the session", async () => {
  const router = await mount(900, "/account?section=profile", [], true);
  await keepTabDraft();
  const prompts: boolean[] = [];
  vi.mocked(startPageLoad).mockImplementation(() => {
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    prompts.push(unload.defaultPrevented);
  });
  const signOuts: string[] = [];
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = getRequestPath(url);
    if (path === "/api/auth/sign-out") {
      signOuts.push(path);
      return Response.json({ success: true });
    }
    throw new Error("Unexpected request");
  });

  await openAccountMenu();
  await act(async () => menuItem("Sign out").click());
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
  const dialog = document.querySelector('[role="alertdialog"][data-open]');
  expect(dialog?.querySelector("h2")?.textContent).toBe("Sign out?");
  expect(dialog?.querySelector("p")?.textContent).toBe(
    "1 tab has unsaved changes. They won't be saved.",
  );
  await vi.waitFor(() => expect(document.activeElement).toBe(promptButton("Cancel")));
  await act(async () => promptButton("Cancel").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull(),
  );
  expect(signOuts).toHaveLength(0);
  expect(startPageLoad).not.toHaveBeenCalled();
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);

  await openAccountMenu();
  await act(async () => menuItem("Sign out").click());
  await vi.waitFor(() => expect(promptButton("Sign out")).toBeDefined());
  await act(async () => promptButton("Sign out").click());
  await vi.waitFor(() => expect(startPageLoad).toHaveBeenCalled());
  expect(vi.mocked(startPageLoad).mock.calls).toStrictEqual([["/sign-in"]]);
  expect(signOuts).toHaveLength(1);
  // The session ends before the page load, so the kept draft raises no native leave prompt.
  expect(prompts).toStrictEqual([false]);
});

it("shows a sign-out failure after the drafts prompt as a global error message, and keeps it in the menu", async () => {
  const router = await mount(900, "/account?section=profile", [], true);
  await keepTabDraft();
  const signOuts: string[] = [];
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = getRequestPath(url);
    if (path !== "/api/auth/sign-out") {
      throw new Error("Unexpected request");
    }
    signOuts.push(path);
    throw new TypeError("Failed to fetch");
  });
  const unconfirmed = "We could not confirm the result. Refresh to check before submitting again.";

  await openAccountMenu();
  await act(async () => menuItem("Sign out").click());
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(promptButton("Cancel")));
  await act(async () => promptButton("Sign out").click());

  // The menu closed for the prompt, so the failure shows as a global message.
  await vi.waitFor(() =>
    expect(
      [...document.querySelectorAll('[data-slot="message"]')].map((item) => item.textContent),
    ).toStrictEqual([unconfirmed]),
  );
  expect(signOuts).toHaveLength(1);
  expect(startPageLoad).not.toHaveBeenCalled();
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);
  // The session and its drafts stay.
  expect(tabs?.getState().draftPaths).toHaveLength(1);

  // Reopening the menu still shows the failure with Reload, since the result is unknown.
  await openAccountMenu();
  expect(document.querySelector('[role="menu"] [role="alert"]')?.textContent).toBe(unconfirmed);
  expect(menuItem("Reload page")).toBeDefined();
  expect(menuItem("Sign out").hasAttribute("data-disabled")).toBe(true);
});

it("keeps sign-out failures in the menu, with reload recovery for an unconfirmed one and no page load", async () => {
  const router = await mount();
  let attempts = 0;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (getRequestPath(url) !== "/api/auth/sign-out") {
      throw new Error("Unexpected request");
    }
    attempts++;
    if (attempts === 1) {
      return new Response(null, { status: 500 });
    }
    throw new TypeError("Failed to fetch");
  });

  await openAccountMenu();
  await act(async () => menuItem("Sign out").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="menu"] [role="alert"]')).not.toBeNull(),
  );
  expect(menuItem("Sign out").hasAttribute("data-disabled")).toBe(false);
  expect(
    [...document.querySelectorAll('[role="menuitem"]')].some(
      (item) => item.textContent === "Reload page",
    ),
  ).toBe(false);

  await act(async () => menuItem("Sign out").click());
  await vi.waitFor(() => expect(menuItem("Reload page")).toBeDefined());
  expect(document.querySelector('[role="menu"] [role="alert"]')).not.toBeNull();
  expect(document.querySelector('[data-slot="message"]')).toBeNull();
  expect(menuItem("Sign out").hasAttribute("data-disabled")).toBe(true);
  expect(attempts).toBe(2);
  expect(startPageLoad).not.toHaveBeenCalled();
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).not.toBeNull();
});

async function fillPassword(autoComplete: string, value: string, index = 0) {
  const input = document.querySelectorAll<HTMLInputElement>(
    `input[autocomplete="${autoComplete}"]`,
  )[index];
  if (!input) {
    throw new Error("Expected password field");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
it("maps a native current-password rejection to its field, translates it, and locks uncertain retry in the real dialog", async () => {
  const router = await mount();
  await act(async () => router.navigate({ to: "/account", search: { section: "security" } }));
  await act(async () => button("Change password").click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
  );
  await fillPassword("current-password", "wrong-current-password");
  await fillPassword("new-password", "new-valid-password");
  await fillPassword("new-password", "new-valid-password", 1);
  let attempts = 0;
  let uncertain = false;
  vi.mocked(fetch).mockImplementation(async () => {
    attempts++;
    if (uncertain) {
      throw new TypeError("offline");
    }
    return Response.json(
      { code: "INVALID_PASSWORD", message: "Private native text" },
      { status: 400 },
    );
  });
  const submit = () => {
    const control = document.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!control) {
      throw new Error("Expected password submit");
    }
    return control;
  };
  await act(async () => submit().click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("The current password is incorrect."),
  );
  expect(document.body.textContent).not.toContain("Private native text");
  const currentPassword = document.querySelector('input[autocomplete="current-password"]');
  expect(currentPassword?.getAttribute("aria-invalid")).toBe("true");
  await vi.waitFor(() => expect(document.activeElement).toBe(currentPassword));
  await act(async () => router.options.context.i18n.changeLanguage("zh-CN"));
  expect(document.body.textContent).toContain("当前密码不正确");
  await act(async () => router.options.context.i18n.changeLanguage("en"));
  await fillPassword("current-password", "different-current-password");
  uncertain = true;
  await vi.waitFor(() =>
    expect(document.body.textContent).not.toContain("The current password is incorrect."),
  );
  await act(async () => submit().click());
  await vi.waitFor(() => expect(attempts).toBe(2));
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.",
    ),
  );
  expect(submit().getAttribute("aria-disabled")).toBe("true");
  expect(attempts).toBe(2);
  expect(button("Reload page")).toBeDefined();
  // The warning takes focus ahead of any field, in the dialog's warning box.
  const warning = document.querySelector('[data-slot="overlay-form-message"] p');
  expect(warning?.querySelector("svg.text-warning")).not.toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(warning));
  await act(async () => submit().click());
  expect(attempts).toBe(2);
  await act(async () => router.options.context.i18n.changeLanguage("zh-CN"));
  expect(warning?.textContent).toContain(
    "未能确认操作结果。请重新加载页面，再到「最近活动」核实后再提交。",
  );
  expect(button("重新加载页面")).toBeDefined();
  await act(async () => router.options.context.i18n.changeLanguage("en"));
});

it("reveals each password field on its own with a show and hide button", async () => {
  const router = await mount();
  await act(async () => router.navigate({ to: "/account", search: { section: "security" } }));
  await act(async () => button("Change password").click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
  );
  const current = document.querySelector<HTMLInputElement>(
    'input[autocomplete="current-password"]',
  );
  const created = document.querySelector<HTMLInputElement>('input[autocomplete="new-password"]');
  expect(current?.type).toBe("password");
  await act(async () =>
    current?.closest("[data-form-field]")?.querySelector<HTMLElement>("button")?.click(),
  );
  expect(current?.type).toBe("text");
  expect(created?.type).toBe("password");
  await fillPassword("current-password", "still-editable");
  expect(current?.value).toBe("still-editable");
});

it("announces a confirmed password change through the shared success message", async () => {
  const router = await mount();
  await act(async () => router.navigate({ to: "/account", search: { section: "security" } }));
  await act(async () => button("Change password").click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
  );
  await fillPassword("current-password", "current-password-value");
  await fillPassword("new-password", "new-valid-password");
  await fillPassword("new-password", "new-valid-password", 1);
  const success = vi.spyOn(message, "success");
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = url instanceof Request ? url.url : String(url);
    if (path.endsWith("/change-password")) {
      return Response.json({ token: "rotated", user: { id: ACCOUNT.id } });
    }
    if (path === "/api/rpc/account/me") {
      return Response.json({ json: ACCOUNT });
    }
    if (path === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items: [] } });
    }
    throw new Error("Unexpected request");
  });
  await act(async () =>
    document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click(),
  );
  await vi.waitFor(() => expect(success).toHaveBeenCalledWith("Your password was changed."));
});

it("reads the Profile's last sign-in relatively, keeping the full time on hover", async () => {
  vi.setSystemTime(new Date("2026-10-14T00:05:30Z"));
  await mount();
  const time = await vi.waitFor(() => {
    const node = document.querySelector('time[datetime="2026-10-14T00:00:00.000Z"]');
    if (!node) {
      throw new Error("Expected the last sign-in time");
    }
    return node;
  });
  expect(time.parentElement?.textContent).toBe("Last sign-in: 5 minutes ago");
  expect(time.getAttribute("title")).toMatch(/^Oct 14, 2026, /);
});

it("validates an empty Profile name with form feedback instead of native constraint UI", async () => {
  await mount();
  await changeName("");
  await act(async () => button("Save").click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[name="name"]')?.getAttribute("aria-invalid")).toBe("true"),
  );
  expect(fetch).not.toHaveBeenCalledWith("/api/rpc/account/updateProfile", expect.anything());
});

it("clears only edited Profile server feedback and keeps uncertain writes locked with reload recovery", async () => {
  await mount();
  await changeName("Rejected name");
  let attempts = 0;
  vi.mocked(fetch).mockImplementation(async () => {
    attempts++;
    if (attempts > 1) {
      throw new TypeError("offline");
    }
    return Response.json(
      {
        json: {
          defined: true,
          code: "BAD_REQUEST",
          message: TENON_ERRORS.BAD_REQUEST.message,
          data: {
            tenon: {
              ...TENON_ERRORS.BAD_REQUEST,
              data: { issues: [{ path: ["name"], code: VALIDATION_RULES.INVALID_VALUE.code }] },
            },
          },
        },
      },
      { status: 400 },
    );
  });
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Check this field."));
  expect(document.querySelector('input[name="name"]')?.getAttribute("aria-invalid")).toBe("true");
  await changeName("Changed name");
  await vi.waitFor(() => expect(document.body.textContent).not.toContain("Check this field."));
  await act(async () => button("Save").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("We could not confirm the result"),
  );
  const input = await changeName("Still uncertain");
  expect(button("Save").disabled).toBe(true);
  expect(button("Reload page")).toBeDefined();
  await act(async () => button("Save").click());
  // A programmatic submission also keeps the lock and its recovery feedback.
  await act(async () => input.form?.requestSubmit());
  expect(document.body.textContent).toContain("We could not confirm the result");
  expect(attempts).toBe(2);
});

// The Profile form's own feedback region, which holds form-level write failures.
function profileMessage() {
  return (
    document.querySelector('input[name="name"]')?.closest("form")?.querySelector("[aria-live]")
      ?.textContent ?? ""
  );
}

it("keeps a Profile form-level rejection through edits until the next attempt, then saves once", async () => {
  const router = await mount();
  const respond = vi.mocked(fetch).getMockImplementation();
  const writes: unknown[] = [];
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    if (url === "/api/rpc/account/updateProfile") {
      writes.push(readJsonBody(options?.body));
      if (writes.length === 1) {
        return Response.json(
          {
            json: {
              defined: true,
              code: "CONFLICT",
              message: TENON_ERRORS.CONFLICT.message,
              data: { tenon: TENON_ERRORS.CONFLICT },
            },
          },
          { status: 409 },
        );
      }
    }
    if (!respond) {
      throw new Error("Expected the mounted request handler");
    }
    return respond(url, options);
  });
  const input = await changeName("Conflicting name");
  await act(async () => button("Save").click());
  await vi.waitFor(() =>
    expect(profileMessage()).toContain("This change conflicts with an existing record."),
  );
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  // An unrelated edit keeps the form-level failure; the next attempt clears it before validating.
  await changeName("");
  expect(profileMessage()).toContain("This change conflicts with an existing record.");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
  expect(profileMessage()).toBe("");
  expect(writes).toHaveLength(1);
  await changeName("Confirmed");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Your profile was saved."));
  expect(profileMessage()).toBe("");
  expect(writes).toHaveLength(2);
  expect(getCachedAccount(router.options.context.queryClient)?.name).toBe("Confirmed");
  expect(button("Save").disabled).toBe(true);
});

it("keeps an acknowledged Profile save when its User list refresh fails, without a write error or another write", async () => {
  const router = await mount();
  const { queryClient } = router.options.context;
  // A retained Users tab keeps its list observed, so the save's list refresh actually refetches.
  let listReads = 0;
  const lists = new QueryObserver(queryClient, {
    queryKey: orpcQuery.user.list.key(),
    queryFn: async () => {
      listReads++;
      if (listReads > 1) {
        throw new TypeError("list refresh failed");
      }
      return null;
    },
  });
  cleanups.push(lists.subscribe(() => {}));
  await vi.waitFor(() => expect(lists.getCurrentResult().status).toBe("success"));
  const input = await changeName("Confirmed");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Your profile was saved."));
  expect(lists.getCurrentResult().status).toBe("error");
  expect(listReads).toBe(2);
  expect(getCachedAccount(queryClient)?.name).toBe("Confirmed");
  expect(input.value).toBe("Confirmed");
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(profileMessage()).toBe("");
  expect(button("Save").disabled).toBe(true);
  expect(
    vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/rpc/account/updateProfile"),
  ).toHaveLength(1);
});

// The actual account route and observer exercise first/next/refresh failures without a UI seam.
function activityPage(start: number, hasNextPage = true) {
  return {
    items: Array.from({ length: 20 }, (_, index) => ({
      id: `019a17e4-3c4b-7000-8000-${String(start + index).padStart(12, "0")}`,
      occurredAt: "2026-10-14T00:00:00Z",
      action: "user.revokeSession",
      outcome: "success",
      errorCode: null,
      ipAddress: "192.0.2.1",
      userAgent: "Mozilla/5.0 (Macintosh) Chrome/130",
      administratorName: index === 0 ? "Grace" : null,
      revokedSessionCount: 0,
      affectedUserAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/140",
      passkeyName: null,
    })),
    pagination: {
      pageSize: 20,
      hasNextPage,
      hasPreviousPage: start > 0,
      startCursor: `start-${start}`,
      endCursor: `next-${start + 20}`,
    },
  };
}
function activityBody() {
  const body = document.querySelector<HTMLDivElement>('section [role="region"][tabindex="0"]');
  if (!body) {
    throw new Error("Expected accessible internal activity scrollport");
  }
  return body;
}

it("reads authenticator addition in the account security history in both languages", async () => {
  const page = activityPage(0, false);
  const router = await mount(900, "/account?section=activity", [], false, async () =>
    Response.json({
      json: {
        ...page,
        items: [{ ...page.items[0], action: "user.addAuthenticator" }],
      },
    }),
  );
  await vi.waitFor(() => expect(activityBody().textContent).toContain("Add authenticator"));
  await act(async () => router.options.context.i18n.changeLanguage("zh-CN"));
  expect(activityBody().textContent).toContain("添加验证器");
  expect(activityBody().textContent).not.toContain("user.addAuthenticator");
});
it("places Passkeys after two-factor authentication on the security pane", async () => {
  await mount(900, "/account?section=security");
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "Use a browser or device that supports passkeys to add one.",
    ),
  );
  expect(
    [...document.querySelectorAll("main h3")].map((heading) => heading.textContent),
  ).toStrictEqual(["Password", "Two-factor authentication", "Passkeys"]);
});
it("names passkeys in the phone section summary", async () => {
  await mount(390, "/account");
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Manage your password, second factor and passkeys"),
  );
});
it("names the passkey of added and removed passkeys in the account security history", async () => {
  const page = activityPage(0, false);
  const router = await mount(900, "/account?section=activity", [], false, async () =>
    Response.json({
      json: {
        ...page,
        items: [
          { ...page.items[0], action: "user.addPasskey", passkeyName: "Safari · iOS" },
          { ...page.items[1], action: "user.removePasskey", passkeyName: "Chrome · macOS" },
        ],
      },
    }),
  );
  await vi.waitFor(() => expect(activityBody().textContent).toContain("Add passkey"));
  expect(activityBody().textContent).toContain("Passkey: Safari · iOS");
  expect(activityBody().textContent).toContain("Remove passkey");
  expect(activityBody().textContent).toContain("Passkey: Chrome · macOS");
  await act(async () => router.options.context.i18n.changeLanguage("zh-CN"));
  expect(activityBody().textContent).toContain("通行密钥：Safari · iOS");
  expect(activityBody().textContent).toContain("删除通行密钥");
});
it("keeps activity scroll position on append/error and resets successful refresh/reentry to 20", async () => {
  const answer = vi
    .fn<(options?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({ json: activityPage(0) }));
  const router = await mount(900, "/account?section=activity", [], false, answer);
  await vi.waitFor(() => expect(activityBody().querySelectorAll("li")).toHaveLength(20));
  const body = activityBody();
  expect(body.className).toContain("overflow-y-auto");
  expect(body.textContent).toContain("Sessions signed out: 0");
  expect(body.textContent).toContain("Administrator: Grace");
  expect(body.textContent).toContain("Signed-out device: Firefox · Windows");
  body.scrollTop = 135;
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(20) }));
  await act(async () => button("Load more").click());
  await vi.waitFor(() => expect(body.querySelectorAll("li")).toHaveLength(40));
  expect(body.scrollTop).toBe(135);
  answer.mockRejectedValueOnce(new TypeError("offline"));
  await act(async () => button("Load more").click());
  await vi.waitFor(() => expect(body.textContent).toContain("Could not load earlier activity"));
  expect(body.querySelectorAll("li")).toHaveLength(40);
  expect(body.contains(button("Try again"))).toBe(true);
  expect(body.scrollTop).toBe(135);
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(40, false) }));
  await act(async () => button("Try again").click());
  await vi.waitFor(() => expect(body.querySelectorAll("li")).toHaveLength(60));
  expect(body.scrollTop).toBe(135);
  answer.mockRejectedValueOnce(new TypeError("offline"));
  await act(async () => button("Refresh").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Could not refresh."));
  expect(body.querySelectorAll("li")).toHaveLength(60);
  expect(body.contains(button("Try again"))).toBe(false);
  expect(body.scrollTop).toBe(135);
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(100, false) }));
  await act(async () => button("Try again").click());
  await vi.waitFor(() => expect(body.querySelectorAll("li")).toHaveLength(20));
  expect(body.scrollTop).toBe(0);
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(120, false) }));
  await act(async () => router.navigate({ to: "/account", search: { section: "devices" } }));
  await new Promise((resolve) => setTimeout(resolve, 5));
  await act(async () => router.navigate({ to: "/account", search: { section: "activity" } }));
  await vi.waitFor(() => expect(activityBody().querySelectorAll("li")).toHaveLength(20));
  expect(activityBody().scrollTop).toBe(0);
});
it("vetoes tab refresh on failed activity read with retained pages and supports initial Retry/empty", async () => {
  const answer = vi
    .fn<(options?: RequestInit) => Promise<Response>>()
    .mockRejectedValueOnce(new TypeError("offline"));
  const router = await mount(390, "/account?section=activity", [], false, answer);
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Could not load recent activity"),
  );
  expect(activityBody().contains(button("Try again"))).toBe(false);
  answer.mockResolvedValueOnce(Response.json({ json: { ...activityPage(0, false), items: [] } }));
  await act(async () => button("Try again").click());
  await vi.waitFor(() => expect(activityBody().textContent).toContain("No security activity yet"));
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(0) }));
  await act(async () => button("Refresh").click());
  await vi.waitFor(() => expect(activityBody().querySelectorAll("li")).toHaveLength(20));
  answer.mockResolvedValueOnce(Response.json({ json: activityPage(20) }));
  await act(async () => button("Load more").click());
  await vi.waitFor(() => expect(activityBody().querySelectorAll("li")).toHaveLength(40));
  if (!tabs) {
    throw new Error("Expected ambient tabs");
  }
  const epoch = tabs.getState().refreshEpoch;
  answer.mockRejectedValueOnce(new TypeError("offline"));
  await act(async () => tabs?.getState().refreshTab(getAccountTabPath()));
  expect(tabs.getState().refreshEpoch).toBe(epoch);
  expect(router.state.location.search).toMatchObject({ section: "activity" });
  expect(activityBody().querySelectorAll("li")).toHaveLength(40);
});

it("preserves Activity's consumed-signal cancellation and one-page preparation under the shared refresh guard", async () => {
  let reads = 0;
  let abandonedSignal: AbortSignal | undefined;
  const pendingRead = Promise.withResolvers<void>();
  const answer = vi.fn<(options?: RequestInit) => Promise<Response>>((options) => {
    reads++;
    if (reads === 1) {
      return Promise.resolve(Response.json({ json: activityPage(0) }));
    }
    if (reads === 2) {
      const signal = options?.signal;
      if (!signal) {
        throw new Error("Expected consumed Activity signal");
      }
      abandonedSignal = signal;
      pendingRead.resolve();
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), {
          once: true,
        });
      });
    }
    return Promise.resolve(Response.json({ json: activityPage(100, false) }));
  });
  const router = await mount(900, "/account?section=activity", [], false, answer);
  await vi.waitFor(() => expect(activityBody().querySelectorAll("li")).toHaveLength(20));
  activityBody().scrollTop = 135;
  await act(async () => button("Load more").click());
  await pendingRead.promise;
  if (!tabs || !guard) {
    throw new Error("Expected shared session owners");
  }
  const store = tabs;
  const scope = guard;
  const epoch = store.getState().refreshEpoch;
  await act(async () => store.getState().refreshTab(getAccountTabPath()));
  expect(abandonedSignal?.aborted).toBe(true);
  expect(store.getState().refreshEpoch).toBe(epoch + 1);
  expect(router.state.location.search).toMatchObject({ section: "activity" });
  expect(activityBody().querySelectorAll("li")).toHaveLength(20);
  expect(activityBody().scrollTop).toBe(0);
  expect(document.querySelector('[role="alertdialog"][data-open]')).toBeNull();
  expect(scope.isSealed()).toBe(false);
});

it("keeps heading, Refresh and narrow Back outside the keyboard-scrollable activity body while loading", async () => {
  const pending = Promise.withResolvers<Response>();
  await mount(390, "/account?section=activity", [], false, () => pending.promise);
  const body = activityBody();
  expect(body.getAttribute("aria-busy")).toBe("true");
  expect(body.textContent).toContain("Loading");
  expect(body.querySelector("h2")).toBeNull();
  expect(body.contains(button("Refresh"))).toBe(false);
  const back = [...document.querySelectorAll("a")].find(
    (node) => node.textContent === "My account",
  );
  expect(back).toBeDefined();
  expect(back && body.contains(back)).toBe(false);
  await act(async () =>
    pending.resolve(Response.json({ json: { ...activityPage(0, false), items: [] } })),
  );
  await vi.waitFor(() => expect(body.textContent).toContain("No security activity yet"));
});

const FACTOR_URI = "otpauth://totp/Tenon:profile@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Tenon";
const FACTOR_CODES = Array.from({ length: 10 }, (_, index) => `Code${index}-Mixed`);
const BACKUP_CODE_LISTS = [
  { codes: FACTOR_CODES },
  { codes: ["One/opaque_CASE-sensitive-code"] },
  { codes: ["Short", "Next/Form+Case", "Legacy-AbCdE-FgHiJ"] },
];
// Exercise the real native client while existing mounted Router/account fixtures retain their owners.
function mockFactorRequests(
  handler: (path: string, options?: RequestInit) => Response | Promise<Response>,
  status: () => {
    twoFactorEnabled: boolean;
    hasAuthenticator: boolean;
    backupCodesRemaining: number;
  },
) {
  const previous = vi.mocked(fetch).getMockImplementation();
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    const path = getRequestPath(url);
    if (path.startsWith("/api/auth/two-factor/")) {
      return handler(path, options);
    }
    if (path === "/api/rpc/account/getTwoFactorStatus") {
      return Response.json({ json: status() });
    }
    if (previous) {
      return previous(url, options);
    }
    throw new Error("Expected existing account transport");
  });
}
async function fillFactorCode(value: string) {
  const input = document.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]');
  if (!input) {
    throw new Error("Expected factor code field");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submitFactor() {
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')?.click(),
  );
}
it.each(BACKUP_CODE_LISTS)(
  "enrols email-only and presents the native backup list %j only after proof",
  async ({ codes }) => {
    expect(BACKUP_CODE_LISTS).toHaveLength(3);
    const router = await mount(390, "/account?section=security");
    let hasEnabled = false;
    const paths: string[] = [];
    const bodies: unknown[] = [];
    mockFactorRequests(
      (path, options) => {
        paths.push(path);
        bodies.push(readJsonBody(options?.body));
        if (path.endsWith("/enable")) {
          return Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: codes });
        }
        if (path.endsWith("/send-otp")) {
          return Response.json({ status: true });
        }
        if (path.endsWith("/verify-otp")) {
          hasEnabled = true;
          return Response.json({ token: "secret-native-token", user: { id: ACCOUNT.id } });
        }
        throw new Error("Unexpected factor request");
      },
      () => ({
        twoFactorEnabled: hasEnabled,
        hasAuthenticator: false,
        backupCodesRemaining: hasEnabled ? codes.length : 0,
      }),
    );
    await vi.waitFor(() => expect(button("Turn on")).toBeDefined());
    await act(async () => button("Turn on").click());
    await vi.waitFor(() =>
      expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
    );
    await act(async () => button("Email code").click());
    await fillPassword("current-password", "secret-current-password");
    await submitFactor();
    await vi.waitFor(() =>
      expect(document.querySelector('input[autocomplete="one-time-code"]')).not.toBeNull(),
    );
    expect(paths).toStrictEqual(["/api/auth/two-factor/enable", "/api/auth/two-factor/send-otp"]);
    expect(hasEnabled).toBe(false);
    await submitFactor();
    expect(paths).toHaveLength(2);
    expect(
      document.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]')?.required,
    ).toBe(true);
    expect(
      document.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]')?.maxLength,
    ).toBe(6);
    expect(document.body.textContent).not.toContain(codes[0]);
    expect(document.querySelector("svg[role=img]")).toBeNull();
    for (const invalid of ["12345", "ab1234"]) {
      await fillFactorCode(invalid);
      await submitFactor();
      expect(paths).toHaveLength(2);
    }
    await fillFactorCode("012345");
    await submitFactor();
    await vi.waitFor(() => expect(document.body.textContent).toContain(codes[0]));
    expect(
      [...document.querySelectorAll('[aria-label="Backup codes"] li')].map(
        (item) => item.textContent,
      ),
    ).toStrictEqual(codes);
    expect(bodies).toStrictEqual([
      { password: "secret-current-password", method: "totp" },
      {},
      { code: "012345" },
    ]);
    expect(document.body.textContent).toContain("Save these codes somewhere safe");
    expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
    const state = JSON.stringify(
      router.options.context.queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => ({ state: mutation.state, options: mutation.options })),
    );
    expect(state).not.toMatch(/secret-current-password|secret-native-token|JBSWY3|Code0|012345/);
    for (const code of codes) {
      expect(state).not.toContain(code);
    }
    await act(async () => button("Done").click());
    await vi.waitFor(() => expect(document.body.textContent).not.toContain(codes[0]));
    expect(button("Turn off")).toBeDefined();
  },
);

it("shows a real QR/manual key and adds an authenticator without replacing backup codes", async () => {
  const router = await mount(900, "/account?section=security");
  const statusOptions = getTwoFactorStatusQueryOptions();
  const nativePaths: string[] = [];
  let hasAuthenticator = false;
  mockFactorRequests(
    (path) => {
      nativePaths.push(path);
      if (path.endsWith("/get-totp-uri")) {
        return Response.json({ totpURI: FACTOR_URI });
      }
      if (path.endsWith("/verify-totp")) {
        hasAuthenticator = true;
        return Response.json({ token: "native", user: { id: ACCOUNT.id } });
      }
      throw new Error("Unexpected factor request");
    },
    () => ({ twoFactorEnabled: true, hasAuthenticator, backupCodesRemaining: 7 }),
  );
  await vi.waitFor(() => expect(button("Turn on")).toBeDefined());
  await act(async () =>
    router.options.context.queryClient.setQueryData(statusOptions.queryKey, {
      twoFactorEnabled: true,
      hasAuthenticator: false,
      backupCodesRemaining: 7,
    }),
  );
  await vi.waitFor(() => expect(button("Add authenticator")).toBeDefined());
  await act(async () => button("Add authenticator").click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
  );
  await fillPassword("current-password", "secret-current-password");
  await submitFactor();
  await vi.waitFor(() => expect(document.body.textContent).toContain("JBSWY3DPEHPK3PXP"));
  const qr = [...document.querySelectorAll("svg")].find(
    (node) => node.querySelector("title")?.textContent === "Authenticator setup QR code",
  );
  expect(qr?.querySelector("title")?.textContent).toBe("Authenticator setup QR code");
  expect(qr?.querySelector("path")?.getAttribute("fill")).toBe("#ffffff");
  await fillFactorCode("012345");
  await submitFactor();
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull(),
  );
  expect(nativePaths).toStrictEqual([
    "/api/auth/two-factor/get-totp-uri",
    "/api/auth/two-factor/verify-totp",
  ]);
  expect(document.body.textContent).toContain("Backup codes remaining: 7");
});

it.each(BACKUP_CODE_LISTS)(
  "regenerates and displays the native backup list %j, then disables with password only",
  async ({ codes }) => {
    expect(BACKUP_CODE_LISTS).toHaveLength(3);
    const router = await mount(900, "/account?section=security");
    let isEnabled = true;
    const paths: string[] = [];
    mockFactorRequests(
      (path, options) => {
        paths.push(path);
        expect(readJsonBody(options?.body)).toStrictEqual({
          password: "secret-current-password",
        });
        if (path.endsWith("/generate-backup-codes")) {
          return Response.json({ status: true, backupCodes: codes });
        }
        if (path.endsWith("/disable")) {
          isEnabled = false;
          return Response.json({ status: true });
        }
        throw new Error("Unexpected native endpoint");
      },
      () => ({
        twoFactorEnabled: isEnabled,
        hasAuthenticator: isEnabled,
        backupCodesRemaining: isEnabled ? codes.length : 0,
      }),
    );
    await vi.waitFor(() => expect(button("Turn on")).toBeDefined());
    await act(async () =>
      router.options.context.queryClient.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
        twoFactorEnabled: true,
        hasAuthenticator: true,
        backupCodesRemaining: 5,
      }),
    );
    await vi.waitFor(() => expect(button("Regenerate")).toBeDefined());
    await act(async () => button("Regenerate").click());
    await vi.waitFor(() =>
      expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
    );
    expect(document.body.textContent).toContain("Every old backup code will stop working");
    await fillPassword("current-password", "secret-current-password");
    await submitFactor();
    await vi.waitFor(() => expect(document.body.textContent).toContain(codes[0]));
    expect(
      [...document.querySelectorAll('[aria-label="Backup codes"] li')].map(
        (item) => item.textContent,
      ),
    ).toStrictEqual(codes);
    expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
    const state = JSON.stringify(
      router.options.context.queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state),
    );
    for (const code of codes) {
      expect(state).not.toContain(code);
    }
    await act(async () => button("Done").click());
    await vi.waitFor(() => expect(document.body.textContent).not.toContain(codes[0]));
    await act(async () => button("Turn off").click());
    await vi.waitFor(() =>
      expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
    );
    await fillPassword("current-password", "secret-current-password");
    await submitFactor();
    await vi.waitFor(() => expect(button("Turn on")).toBeDefined());
    expect(paths).toStrictEqual([
      "/api/auth/two-factor/generate-backup-codes",
      "/api/auth/two-factor/disable",
    ]);
  },
);

const MALFORMED_BACKUP_RESULTS = [
  { name: "missing list", response: {} },
  { name: "empty list", response: { backupCodes: [] } },
  { name: "empty code", response: { backupCodes: [""] } },
  { name: "missing result", response: null },
];
const MALFORMED_BACKUP_WRITES = MALFORMED_BACKUP_RESULTS.flatMap((result) =>
  (["enable", "regenerate"] as const).map((operation) => ({ ...result, operation })),
);
it.each(MALFORMED_BACKUP_WRITES)(
  "locks $operation after a $name ACK without repeating the native write",
  async ({ operation, response }) => {
    expect(MALFORMED_BACKUP_WRITES).toHaveLength(8);
    const router = await mount(900, "/account?section=security");
    await vi.waitFor(() => expect(button("Turn on")).toBeDefined());
    let attempts = 0;
    const isEnabled = operation === "regenerate";
    mockFactorRequests(
      () => {
        attempts++;
        return Response.json(response === null ? null : { ...response, totpURI: FACTOR_URI });
      },
      () => ({
        twoFactorEnabled: isEnabled,
        hasAuthenticator: isEnabled,
        backupCodesRemaining: isEnabled ? 5 : 0,
      }),
    );
    await act(async () =>
      router.options.context.queryClient.refetchQueries({
        queryKey: getTwoFactorStatusQueryOptions().queryKey,
      }),
    );
    await vi.waitFor(() => expect(button(isEnabled ? "Regenerate" : "Turn on")).toBeDefined());
    await act(async () => button(isEnabled ? "Regenerate" : "Turn on").click());
    await vi.waitFor(() =>
      expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
    );
    await fillPassword("current-password", "secret-current-password");
    await submitFactor();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain("We could not confirm the result"),
    );
    expect(button("Reload page")).toBeDefined();
    expect(
      document
        .querySelector('[role="dialog"] button[type="submit"]')
        ?.getAttribute("aria-disabled"),
    ).toBe("true");
    expect(document.querySelector('[aria-label="Backup codes"]')).toBeNull();
    expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
    await submitFactor();
    expect(attempts).toBe(1);
    const state = JSON.stringify(
      router.options.context.queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state),
    );
    expect(state).not.toContain("secret-current-password");
    expect(state).not.toContain(FACTOR_URI);
  },
);

it("locks unconfirmed enrolment instead of repeating the native write", async () => {
  await mount(900, "/account?section=security");
  let attempts = 0;
  mockFactorRequests(
    () => {
      attempts++;
      throw new TypeError("offline");
    },
    () => ({ twoFactorEnabled: false, hasAuthenticator: false, backupCodesRemaining: 0 }),
  );
  await vi.waitFor(() => expect(button("Turn on")).toBeDefined());
  await act(async () => button("Turn on").click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
  );
  await fillPassword("current-password", "secret-current-password");
  await submitFactor();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("We could not confirm the result"),
  );
  expect(button("Reload page")).toBeDefined();
  expect(button("Continue").getAttribute("aria-disabled")).toBe("true");
  await submitFactor();
  expect(attempts).toBe(1);
});

// Native Auth sends JSON text; assert the transport representation before inspecting it.
function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}

const PASSWORD_FACTOR_OPERATIONS = ["disable", "regenerate"] as const;
it.each(PASSWORD_FACTOR_OPERATIONS)(
  "blocks an open %s dialog after failed/changed status reads and keeps read-only recovery reachable",
  async (operation) => {
    expect(PASSWORD_FACTOR_OPERATIONS).toHaveLength(2);
    const router = await mount(900, "/account?section=security");
    await vi.waitFor(() => expect(button("Turn on")).toBeDefined());
    let isEnabled = true;
    let hasReadFailed = false;
    let nativeWrites = 0;
    const previous = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (url, options) => {
      const path = getRequestPath(url);
      if (path === "/api/rpc/account/getTwoFactorStatus") {
        if (hasReadFailed) {
          throw new TypeError("offline");
        }
        return Response.json({
          json: {
            twoFactorEnabled: isEnabled,
            hasAuthenticator: isEnabled,
            backupCodesRemaining: isEnabled ? 10 : 0,
          },
        });
      }
      if (path.startsWith("/api/auth/two-factor/")) {
        nativeWrites++;
        return Response.json({ status: true, backupCodes: FACTOR_CODES });
      }
      if (previous) {
        return previous(url, options);
      }
      throw new Error("Expected existing request");
    });
    const cache = router.options.context.queryClient;
    const key = getTwoFactorStatusQueryOptions().queryKey;
    await act(async () => cache.refetchQueries({ queryKey: key }));
    await vi.waitFor(() =>
      expect(button(operation === "disable" ? "Turn off" : "Regenerate")).toBeDefined(),
    );
    await act(async () => button(operation === "disable" ? "Turn off" : "Regenerate").click());
    await vi.waitFor(() =>
      expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull(),
    );
    await fillPassword("current-password", "secret-current-password");
    hasReadFailed = true;
    await act(async () => cache.refetchQueries({ queryKey: key }));
    const submit = document.querySelector<HTMLButtonElement>(
      '[role="dialog"] button[type="submit"]',
    );
    await submitFactor();
    expect(nativeWrites).toBe(0);
    await vi.waitFor(() => expect(submit?.getAttribute("aria-disabled")).toBe("true"));
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].some(
          (control) => control.textContent === "Try again",
        ),
      ).toBe(true),
    );
    const retry = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (control) => control.textContent === "Try again",
    );
    if (!retry) {
      throw new Error("Expected in-dialog read recovery");
    }
    hasReadFailed = false;
    await act(async () => retry.click());
    await vi.waitFor(() => expect(submit?.getAttribute("aria-disabled")).toBe("false"));
    expect(nativeWrites).toBe(0);
    isEnabled = false;
    await act(async () => cache.refetchQueries({ queryKey: key }));
    await submitFactor();
    expect(nativeWrites).toBe(0);
    await vi.waitFor(() => expect(submit?.getAttribute("aria-disabled")).toBe("true"));
    expect(document.body.textContent).toContain("Your security settings changed");
  },
);
