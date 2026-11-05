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
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import {
  getCachedAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { SettingsSheet } from "./settings-sheet.tsx";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
let queryClient: QueryClient | undefined;

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  if (queryClient) {
    removeCachedAccount(queryClient);
    queryClient.clear();
  }
  queryClient = undefined;
  applyAccountAppearance(null);
});

async function mountSettings(preferences: Account["preferences"]) {
  const account: Account = {
    id: crypto.randomUUID(),
    email: "themes@example.test",
    name: "Theme reviewer",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    preferences,
  };
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient = cache;
  setCachedAccount(cache, account);
  applyAccountAppearance(account);
  const route = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
  const settings = createRoute({
    getParentRoute: () => route,
    path: "/",
    beforeLoad: () => ({ me: getCachedAccount(cache) }),
    component: SettingsSheet,
  });
  const router = createRouter({
    routeTree: route.addChildren([settings]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient: cache },
    isServer: false,
    origin: "http://localhost",
    scrollRestoration: false,
  });
  await router.load();
  await render(
    <QueryClientProvider client={cache}>
      <I18nextProvider i18n={createI18n()}>
        <TooltipProvider>
          <PreferenceConfigProvider>
            <RouterProvider router={router} />
          </PreferenceConfigProvider>
        </TooltipProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

it("keeps the sheet's Select options at least 44px tall on coarse pointers at a 14px root", async () => {
  await mountSettings(preferencesSchema.parse({ tokens: { typography: { rootFontSizePx: 14 } } }));
  expect(getComputedStyle(document.documentElement).fontSize).toBe("14px");
  await userEvent.click(page.getByRole("button", { name: "Interface settings" }));
  await userEvent.click(page.getByRole("tab", { name: "Form", exact: true }));
  await userEvent.click(page.getByRole("combobox", { name: "Control appearance" }));
  const options = page.getByRole("option");
  await expect.element(options.first()).toBeVisible();
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const heights = options.elements().map((option) => option.getBoundingClientRect().height);
  expect(heights.length).toBeGreaterThan(0);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
});
