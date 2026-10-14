// @vitest-environment jsdom
import { createBrowserHistory, createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { invalidateAccountSessions } from "#/lib/apis/account/get-sessions.api.ts";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { startPageLoad } from "#/lib/utils/page-load.util.ts";
import { getRouter } from "#/router.tsx";
import { appearanceSchema } from "@tenon/contracts/schemas";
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
  appearance: appearanceSchema.parse({}),
  permissions: [],
};
let root: ReturnType<typeof createRoot> | undefined;
const cleanups: (() => void)[] = [];
const routers: ReturnType<typeof getRouter>[] = [];
let tabs: ReturnType<typeof usePageTabsStore> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  for (const router of routers.splice(0)) {
    router.options.context.queryClient.clear();
  }
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  document.body.replaceChildren();
  vi.mocked(startPageLoad).mockReset();
  vi.restoreAllMocks();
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
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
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
    useEffect(() => {
      tabs = store;
    }, [store]);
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
    history.push(href);
    history.flush?.();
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
  expect(document.body.textContent).toContain("Oct 14, 2026");
  const input = await changeName("Local draft");
  expect(input.required).toBe(true);
  input.focus();
  await act(async () =>
    setCachedAccount(router.options.context.queryClient, {
      ...ACCOUNT,
      appearance: { ...ACCOUNT.appearance, themeMode: "dark" },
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

it("signs out a dirty Profile with one sign-in page load, clearing tabs and appearance without a leave prompt", async () => {
  const router = await mount(900, "/account?section=profile", [], true);
  await changeName("Unsaved before sign-out");
  const ordinaryUnload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(ordinaryUnload);
  expect(ordinaryUnload.defaultPrevented).toBe(true);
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
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(router.state.location.pathname).toBe("/account");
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
it("maps a native current-password rejection to its field, translates it, and locks uncertain retry in the real FormDialog", async () => {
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
    expect(document.body.textContent).toContain("We could not confirm the result"),
  );
  expect(submit().getAttribute("aria-disabled")).toBe("true");
  expect(attempts).toBe(2);
  expect(document.body.textContent).toContain("We could not confirm the result");
  expect(button("Reload page")).toBeDefined();
  await act(async () => submit().click());
  expect(attempts).toBe(2);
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
  await changeName("Still uncertain");
  expect(button("Save").disabled).toBe(true);
  expect(button("Reload page")).toBeDefined();
  await act(async () => button("Save").click());
  expect(attempts).toBe(2);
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
  await act(async () => tabs?.getState().refreshTab("/account"));
  expect(tabs.getState().refreshEpoch).toBe(epoch);
  expect(router.state.location.search).toMatchObject({ section: "activity" });
  expect(activityBody().querySelectorAll("li")).toHaveLength(40);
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
