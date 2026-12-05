import { RiHome5Line, RiSettings3Line, RiTeamLine } from "@remixicon/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

import { AppLayout } from "./app-layout.tsx";

let queryClient: QueryClient | undefined;

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  queryClient?.clear();
  queryClient = undefined;
  applyAccountAppearance(null);
  localStorage.clear();
  sessionStorage.clear();
});

async function mountFrame(layout: Partial<LayoutPreferences> = {}, extraMenus = 0) {
  const i18n = createI18n();
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient = cache;
  const account: Awaited<ReturnType<typeof orpcClient.account.me>> = {
    id: "019a17e4-3c4b-7000-8000-000000000072",
    name: "Frame",
    email: "frame@example.test",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: ["user.read"],
    locale: "en",
    preferences: preferencesSchema.parse({
      themeMode: "light",
      layout,
      tokens: { typography: { rootFontSizePx: 14 } },
    }),
  };
  setCachedAccount(cache, account);
  applyAccountAppearance(account);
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
        <AppLayout />
      </PageTabsProvider>
    ),
  });
  const home = createRoute({
    getParentRoute: () => app,
    path: "/",
    component: () => (
      <>
        <h1>Frame page</h1>
        <div aria-hidden="true" style={{ height: 1600 }} />
      </>
    ),
    staticData: { title: "navigation.home", nav: { icon: RiHome5Line, group: "home", order: 0 } },
  });
  const users = createRoute({
    getParentRoute: () => app,
    path: "system/users",
    component: () => <h1>Users page</h1>,
    staticData: {
      title: "navigation.users",
      nav: { icon: RiTeamLine, group: "system", order: 0, permission: "user.read" },
    },
  });
  const settings = createRoute({
    getParentRoute: () => app,
    path: "settings",
    staticData: {
      title: "navigation.systemGroup",
      nav: { icon: RiSettings3Line, group: "system", order: 1 },
    },
  });
  const detail = createRoute({
    getParentRoute: () => settings,
    path: "detail",
    component: () => <h1>Detail page</h1>,
    staticData: { title: "navigation.users", nav: { icon: RiTeamLine, group: "system", order: 0 } },
  });
  const extras = Array.from({ length: extraMenus }, (_, index) =>
    createRoute({
      getParentRoute: () => app,
      path: `extra-${index}`,
      component: () => <h1>Extra page</h1>,
      staticData: {
        title: "navigation.users",
        nav: { icon: RiTeamLine, group: "home", order: index + 1 },
      },
    }),
  );
  const router = createRouter({
    routeTree: base.addChildren([
      app.addChildren([home, ...extras, users, settings.addChildren([detail])]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient: cache, i18n },
  });
  await router.load();
  await render(
    <QueryClientProvider client={cache}>
      <I18nextProvider i18n={i18n}>
        <PreferenceConfigProvider>
          <RouterProvider router={router} />
        </PreferenceConfigProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return router;
}

it("keeps navigation search options at least 44px tall on coarse pointers at a 14px root", async () => {
  await mountFrame();
  await expect.element(page.getByRole("heading", { name: "Frame page" })).toBeVisible();
  expect(getComputedStyle(document.documentElement).fontSize).toBe("14px");
  await userEvent.keyboard("{Control>}k{/Control}");
  // Home has no trail line, so its option is a single line that needs the floor to reach 44px.
  await userEvent.fill(page.getByRole("combobox"), "Home");
  const option = page.getByRole("option", { name: "Home" });
  await expect.element(option).toBeVisible();
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  // The computed height ignores the dialog's opening scale(0.94), which the client rect includes.
  expect(Number.parseFloat(getComputedStyle(option.element()).height)).toBeGreaterThanOrEqual(44);
});

// Approximate lightness (0 to 1) of a computed colour, read back through a canvas so any colour
// syntax works.
function lightness(color: string) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    throw new Error("Expected a 2D canvas");
  }
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
}

it("draws desktop sidebar text in its dark region's colour while the page stays light", async () => {
  await page.viewport(1440, 900);
  await mountFrame({ isDarkSidebarEnabled: true });
  await expect.element(page.getByRole("heading", { name: "Frame page" })).toBeVisible();
  const sidebar = document.querySelector<HTMLElement>('[data-slot="sidebar-container"]');
  if (!sidebar) {
    throw new Error("Expected the desktop sidebar");
  }
  expect(sidebar.dataset.appearanceRegion).toBe("dark");
  expect(lightness(getComputedStyle(document.body).color)).toBeLessThan(0.5);
  expect(lightness(getComputedStyle(sidebar).color)).toBeGreaterThan(0.5);
});

it.each(["vertical", "vertical-mix", "top-hybrid-sidebar-first"] as const)(
  "scrolls a long collapsed %s menu to its last entry in a low viewport",
  async (navigationMode) => {
    // Below 1024px the side navigation collapses to its icon rail; 320px cannot show every entry.
    await page.viewport(900, 320);
    await mountFrame({ navigationMode }, 24);
    await expect.element(page.getByRole("heading", { name: "Frame page" })).toBeVisible();
    const sidebar = document.querySelector<HTMLElement>('[data-slot="sidebar"]');
    const last = document.querySelector<HTMLAnchorElement>('a[href="/extra-23"]');
    const menu = last?.closest<HTMLElement>('[data-slot="sidebar-content"]');
    if (!sidebar || !last || !menu) {
      throw new Error("Expected the collapsed menu and its last entry");
    }
    expect(sidebar.getAttribute("data-state")).toBe("collapsed");
    await expect.element(last).not.toBeInViewport();
    const owner = document.querySelector('[data-scroll-restoration-id="main-content"]');
    const pageOffset = owner?.scrollTop;
    expect(owner).not.toBeNull();
    expect(owner?.scrollHeight).toBeGreaterThan(owner?.clientHeight ?? 0);
    await userEvent.wheel(menu, { delta: { y: 2000 } });
    await expect.element(last).toBeInViewport({ ratio: 1 });
    expect(menu.scrollTop).toBeGreaterThan(0);
    expect(owner?.scrollTop).toBe(pageOffset);
  },
);
