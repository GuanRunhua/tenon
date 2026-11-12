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
import { StrictMode, useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { AppLayout } from "#/components/layout/app-layout/app-layout.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { DialogProvider } from "./dialog-provider.tsx";

let screen: Awaited<ReturnType<typeof render>> | undefined;
let queryClient: QueryClient | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  queryClient?.clear();
  localStorage.clear();
  sessionStorage.clear();
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("preserves tablet sidebar state across pages while retiring dialogs without StrictMode leaks", async () => {
  await page.viewport(900, 800);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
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
    path: "system/users",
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
  screen = await render(
    <StrictMode>
      <QueryClientProvider client={cache}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  const sidebar = document.querySelector<HTMLElement>("[data-slot=sidebar]");
  const toggle = page.getByRole("button", {
    name: i18n.t("common:navigation.toggleSidebar"),
    exact: true,
  });
  const main = page.getByRole("main", { includeHidden: true }).element();
  if (!sidebar || !toggle || !main) {
    throw new Error("Expected the mounted application layout");
  }
  await expect.poll(() => sidebar.dataset.state).toBe("collapsed");
  await userEvent.click(toggle);
  await expect.poll(() => sidebar.dataset.state).toBe("expanded");
  const retired = vi.fn<(value: unknown) => void>();
  const firstShown = NiceModal.show(Example);
  void firstShown.then(retired);
  await expect.element(page.getByRole("alertdialog", { name: "Example dialog" })).toBeVisible();
  expect(retired).not.toHaveBeenCalled();
  await router.navigate({ to: "/", search: { marker: "kept" } });
  await expect.element(page.getByRole("alertdialog", { name: "Example dialog" })).toBeVisible();
  expect(retired).not.toHaveBeenCalled();
  await router.navigate({ to: "/system/users" });
  await expect
    .element(page.getByRole("alertdialog", { name: "Example dialog" }))
    .not.toBeInTheDocument();
  await expect.poll(() => retired).toHaveBeenCalledWith(undefined);
  expect(document.querySelector("[data-slot=sidebar]")).toBe(sidebar);
  await expect.poll(() => sidebar.dataset.state).toBe("expanded");
  expect(page.getByRole("main", { includeHidden: true }).element()).toBe(main);
  await expect.element(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
  const signedOut = vi.fn<(value: unknown) => void>();
  const secondShown = NiceModal.show(Example);
  void secondShown.then(signedOut);
  expect(secondShown).not.toBe(firstShown);
  await expect.element(page.getByRole("alertdialog", { name: "Example dialog" })).toBeVisible();
  await expect.poll(() => sidebar.dataset.state).toBe("expanded");
  expect(page.getByRole("main", { includeHidden: true }).element()).toBe(main);
  expect(signedOut).not.toHaveBeenCalled();
  await router.navigate({ href: "/automatic" });
  await expect.poll(() => signedOut).toHaveBeenCalledWith(undefined);
  expect(automaticallyShown).not.toBe(secondShown);
  expect(automaticallyClosed).not.toHaveBeenCalled();
  await expect.element(page.getByRole("alertdialog", { name: "Example dialog" })).toBeVisible();
  await router.navigate({ to: "/sign-in" });
  await expect
    .element(page.getByRole("alertdialog", { name: "Example dialog" }))
    .not.toBeInTheDocument();
  await expect.poll(() => signedOut).toHaveBeenCalledWith(undefined);
  await expect.poll(() => automaticallyClosed).toHaveBeenCalledWith(undefined);
});
