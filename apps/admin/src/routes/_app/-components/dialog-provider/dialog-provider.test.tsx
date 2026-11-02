// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { RiHome5Line } from "@remixicon/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { AppLayout } from "#/components/layout/app-layout/app-layout.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { DialogProvider } from "./dialog-provider.tsx";

// jsdom has no Web Animations; the current marker slides natively between these pages.
vi.mock("motion/mini", () => ({ animate: () => ({ cancel: () => {} }) }));

let root: ReturnType<typeof createRoot> | undefined;
let queryClient: QueryClient | undefined;
const scrollByDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollBy");
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  queryClient?.clear();
  localStorage.clear();
  sessionStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (scrollByDescriptor) {
    Object.defineProperty(HTMLElement.prototype, "scrollBy", scrollByDescriptor);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollBy");
  }
});

it("preserves tablet sidebar state across pages while retiring dialogs without StrictMode leaks", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 768px)",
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
  Object.defineProperty(HTMLElement.prototype, "scrollBy", {
    configurable: true,
    value: function (this: HTMLElement, options: ScrollToOptions) {
      this.scrollLeft += options.left ?? 0;
      this.scrollTop += options.top ?? 0;
      this.dispatchEvent(new Event("scroll"));
    },
  });
  const i18n = createI18n();
  const cache = new QueryClient();
  queryClient = cache;
  const account: Awaited<ReturnType<typeof orpcClient.account.me>> = {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    email: "layout@example.test",
    name: "Layout",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    preferences: preferencesSchema.parse({}),
    locale: "en",
    permissions: [],
  };
  setCachedAccount(cache, account);
  const Example = NiceModal.create(() => (
    <ConfirmDialog
      title="Example dialog"
      tone="neutral"
      confirmLabel="Confirm"
      onConfirm={async () => {}}
    >
      <div data-example-dialog>Example dialog</div>
    </ConfirmDialog>
  ));
  let automaticallyShown: Promise<unknown> | undefined;
  const automaticallyClosed = vi.fn<(value: unknown) => void>();
  function AutomaticPage() {
    useEffect(() => {
      automaticallyShown = NiceModal.show(Example);
      void automaticallyShown.then(automaticallyClosed);
    }, []);
    return <h1 tabIndex={-1}>Automatic</h1>;
  }
  const base = createRootRouteWithContext<{
    queryClient: QueryClient;
    i18n: ReturnType<typeof createI18n>;
  }>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: account, ability: defineAbilityFor(account.permissions) }),
    component: () => (
      <PageTabsProvider>
        <DialogProvider>
          <AppLayout />
        </DialogProvider>
      </PageTabsProvider>
    ),
  });
  const first = createRoute({
    getParentRoute: () => app,
    path: "/",
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
    component: () => <h1 tabIndex={-1}>Home</h1>,
  });
  const second = createRoute({
    getParentRoute: () => app,
    path: "users",
    staticData: { title: "navigation.users" },
    component: () => <h1 tabIndex={-1}>Users</h1>,
  });
  const guest = createRoute({
    getParentRoute: () => base,
    path: "sign-in",
    component: () => <div>Sign in</div>,
  });
  const automatic = createRoute({
    getParentRoute: () => app,
    path: "automatic",
    staticData: { title: "navigation.home" },
    component: AutomaticPage,
  });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([first, second, automatic]), guest]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient: cache, i18n },
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <StrictMode>
        <QueryClientProvider client={cache}>
          <I18nextProvider i18n={i18n}>
            <RouterProvider router={router} />
          </I18nextProvider>
        </QueryClientProvider>
      </StrictMode>,
    ),
  );
  const sidebar = container.querySelector<HTMLElement>("[data-slot=sidebar]");
  const toggle = container.querySelector<HTMLButtonElement>("header button[aria-keyshortcuts]");
  const main = container.querySelector("main");
  if (!sidebar || !toggle || !main) {
    throw new Error("Expected the mounted application layout");
  }
  expect(sidebar.dataset.state).toBe("collapsed");
  await act(async () => toggle.click());
  expect(sidebar.dataset.state).toBe("expanded");
  const retired = vi.fn<(value: unknown) => void>();
  let firstShown: Promise<unknown> | undefined;
  await act(async () => {
    firstShown = NiceModal.show(Example);
    void firstShown.then(retired);
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  expect(retired).not.toHaveBeenCalled();
  await act(async () => {
    await router.navigate({ to: "/", search: { marker: "kept" } });
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  expect(retired).not.toHaveBeenCalled();
  await act(async () => {
    await router.navigate({ to: "/users" });
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(0);
  expect(retired).toHaveBeenCalledWith(undefined);
  expect(container.querySelector("[data-slot=sidebar]")).toBe(sidebar);
  expect(sidebar.dataset.state).toBe("expanded");
  expect(container.querySelector("main")).toBe(main);
  expect(main.querySelector("h1")?.textContent).toBe("Users");
  const signedOut = vi.fn<(value: unknown) => void>();
  let secondShown: Promise<unknown> | undefined;
  await act(async () => {
    secondShown = NiceModal.show(Example);
    void secondShown.then(signedOut);
  });
  expect(secondShown).not.toBe(firstShown);
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  expect(sidebar.dataset.state).toBe("expanded");
  expect(container.querySelector("main")).toBe(main);
  expect(signedOut).not.toHaveBeenCalled();
  await act(async () => {
    await router.navigate({ href: "/automatic" });
  });
  expect(signedOut).toHaveBeenCalledWith(undefined);
  expect(automaticallyShown).not.toBe(secondShown);
  expect(automaticallyClosed).not.toHaveBeenCalled();
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(1);
  await act(async () => {
    await router.navigate({ to: "/sign-in" });
  });
  expect(document.querySelectorAll("[data-example-dialog]")).toHaveLength(0);
  expect(signedOut).toHaveBeenCalledWith(undefined);
  expect(automaticallyClosed).toHaveBeenCalledWith(undefined);
});
