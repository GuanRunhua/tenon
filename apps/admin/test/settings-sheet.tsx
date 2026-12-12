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
import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { SettingsSheet } from "#/components/appearance/settings-sheet/settings-sheet.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Input } from "#/components/ui/input.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import {
  getCachedAccount,
  clearSessionState,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { updatePreferencesInputSchema } from "@tenon/contracts/schemas";

// The shared harness of the split SettingsSheet tests: the open Sheet beside a business form,
// on the real account Query, appearance store and router; only HTTP is a fixture.

export type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
let queryClient: QueryClient | undefined;

export function cleanupSettings() {
  if (queryClient) {
    clearSessionState(queryClient);
    queryClient.clear();
  }
  queryClient = undefined;
  applyAccountAppearance(null);
}

// Mounts at 900×800 (the old stub matched no width query) and opens the Sheet and its Brand colour
// editor, with focus on Close.
export async function mountSettings(preferences = DEFAULT_APPEARANCE) {
  await page.viewport(900, 800);
  const account: Account = {
    id: crypto.randomUUID(),
    email: "themes@example.test",
    name: "Theme reviewer",
    locale: "zh-CN",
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
  const i18n = createI18n();
  const route = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
  const settings = createRoute({
    getParentRoute: () => route,
    path: "/",
    beforeLoad: () => ({ me: getCachedAccount(cache) }),
    component: () => (
      <>
        <FormPresentation id="business-form">
          <FormField label="Business name" required>
            <Input defaultValue="Unsaved name" />
          </FormField>
        </FormPresentation>
        <SettingsSheet />
      </>
    ),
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
      <I18nextProvider i18n={i18n}>
        <TooltipProvider>
          <PreferenceConfigProvider>
            <RouterProvider router={router} />
          </PreferenceConfigProvider>
        </TooltipProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await userEvent.click(page.getByRole("button", { name: "Interface settings" }));
  await expect
    .poll(() => document.querySelector('[data-slot="sheet-content"]')?.hasAttribute("data-open"))
    .toBe(true);
  await expect.poll(() => document.querySelector("[data-settings-sheet-loading]")).toBeNull();
  page.getByRole("button", { name: "Close settings" }).element().focus();
  await openColor();
  return { account, cache, i18n };
}

export function field(label: string) {
  const result = [
    ...document.querySelectorAll<HTMLElement>("[data-form-field], [data-settings-row]"),
  ].find(
    (element) =>
      (element.querySelector("[data-form-label-name]")?.textContent ??
        element.querySelector("[data-settings-label]")?.textContent) === label,
  );
  if (!result) {
    throw new Error(`Expected field ${label}`);
  }
  return result;
}

// The actual swatch opens its retained editor before interacting with the HEX/preset controls.
export async function openColor(label = "Brand colour") {
  const trigger = field(label).querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]');
  if (!trigger) {
    throw new Error(`Expected colour swatch ${label}`);
  }
  if (trigger.getAttribute("aria-expanded") !== "true") {
    await userEvent.click(page.elementLocator(trigger));
  }
  await expect.poll(() => trigger.getAttribute("aria-expanded")).toBe("true");
}

// Preset cards have no role of their own; their name and `data-current` are what the Sheet reads.
export function presetCard(name: string) {
  const card = [...document.querySelectorAll<HTMLElement>(".settings-preset-card")].find(
    (element) => element.querySelector(".settings-preset-name")?.textContent === name,
  );
  if (!card) {
    throw new Error(`Expected preset card ${name}`);
  }
  return card;
}

export function presetAction(name: string) {
  const action = presetCard(name).querySelector<HTMLButtonElement>("button");
  if (!action) {
    throw new Error(`Expected Apply/Reapply ${name}`);
  }
  return action;
}

export async function group(name: string) {
  await userEvent.click(page.getByRole("tab", { name, exact: true }));
}

// Inspect the actual public request before returning a complete server-shaped acknowledgement.
export function requestPatch(options: RequestInit | undefined) {
  if (typeof options?.body !== "string") {
    throw new Error("Expected serialized preference request");
  }
  const value: unknown = JSON.parse(options.body);
  if (typeof value !== "object" || value === null || !("json" in value)) {
    throw new Error("Expected RPC input envelope");
  }
  return updatePreferencesInputSchema.parse(value.json);
}

// Descriptions and the transition group have owners that persist across group changes.
export function descriptions(control: Element) {
  return (control.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
}

export function entryGroup() {
  return page.getByRole("radiogroup", { name: "Page transition", exact: true }).element();
}
