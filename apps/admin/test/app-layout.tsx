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
import { render } from "vitest-browser-react";

import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { AppLayout } from "#/components/layout/app-layout/app-layout.tsx";
import { PageTabsProvider } from "#/components/layout/page-tabs-provider/page-tabs-provider.tsx";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

// The shared harness of AppLayout's mouse and touch tests at a 14px root: the frame over plain
// pages, without the business form and table of `app-frame.tsx`.

let queryClient: QueryClient | undefined;

// Each file calls this after every test.
export function resetLayout() {
  queryClient?.clear();
  queryClient = undefined;
  applyAccountAppearance(null);
  localStorage.clear();
  sessionStorage.clear();
}

export async function mountFrame(layout: Partial<LayoutPreferences> = {}, extraMenus = 0) {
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
