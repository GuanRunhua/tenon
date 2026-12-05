import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { switchAndRememberLocale } from "#/lib/utils/locale.util.ts";
import enCommon from "#/locales/en/common.json";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { LocaleChangeProvider } from "./locale-change-provider.tsx";

let cache: QueryClient | undefined;
afterEach(() => {
  cache?.clear();
  cache = undefined;
});

async function mount(i18n = createI18n()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false }, mutations: { retry: false } },
  });
  cache = queryClient;
  const account: Awaited<ReturnType<typeof orpcClient.account.me>> = {
    id: crypto.randomUUID(),
    email: "locale@example.test",
    name: "Locale",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    preferences: preferencesSchema.parse({}),
  };
  setCachedAccount(queryClient, account);
  function Page() {
    const [isVisible, setVisible] = useState(true);
    return (
      <LocaleChangeProvider>
        <button type="button" onClick={() => setVisible(false)}>
          Hide Header language
        </button>
        {isVisible && <LanguageSelector isCompact />}
        <LanguageSelector isLabelVisible />
      </LocaleChangeProvider>
    );
  }
  const route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
    beforeLoad: async () => {
      const me = getCachedAccount(queryClient) ?? null;
      await switchAndRememberLocale(i18n, me?.locale ?? "en");
      return { me };
    },
    component: Page,
  });
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient },
    isServer: false,
    origin: "http://localhost",
    scrollRestoration: false,
  });
  await router.load();
  await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  // Both selectors share one name; the Header's compact one comes first.
  await expect.element(triggers().nth(1)).toBeVisible();
  return { account, queryClient, i18n, router };
}

// The trigger names the current language in the interface language, both of which the switch
// changes once the layout reloads the Chinese resources.
function triggers() {
  return page.getByRole("button", { name: /^(Language: |语言：)/ });
}

function menuItems() {
  return page.getByRole("menuitemradio");
}

async function chooseChinese() {
  await userEvent.click(triggers().first());
  await userEvent.click(page.getByRole("menuitemradio", { name: "中文" }));
}

function isEveryTrigger(check: (button: HTMLButtonElement) => boolean) {
  const buttons = triggers().elements();
  return (
    buttons.length > 0 &&
    buttons.every((button) => button instanceof HTMLButtonElement && check(button))
  );
}

it("shares resource-loading and pending state across Header and General with one save and one layout completion", async () => {
  const i18n = createI18n();
  const loading = Promise.withResolvers<void>();
  // react-i18next captures bound methods in its wrapper; install before the first render.
  const reload = vi.spyOn(i18n, "reloadResources").mockImplementation(async () => {
    await loading.promise;
    i18n.addResourceBundle("zh-CN", "common", enCommon);
  });
  const fixture = await mount(i18n);
  const response = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  await chooseChinese();
  await expect
    .poll(() =>
      isEveryTrigger((button) => button.disabled && button.getAttribute("aria-busy") === "true"),
    )
    .toBe(true);
  expect(triggers().elements()).toHaveLength(2);
  expect(reload).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
  // A press on the disabled General trigger while resources load starts nothing.
  await userEvent.click(triggers().nth(1), { force: true });
  loading.resolve();
  await expect.poll(() => request.mock.calls.length).toBe(1);
  expect(isEveryTrigger((button) => button.disabled)).toBe(true);
  response.resolve(Response.json({ json: { ...fixture.account, locale: "zh-CN" } }));
  await expect.poll(() => isEveryTrigger((button) => !button.disabled)).toBe(true);
  expect(invalidate).toHaveBeenCalledOnce();
  expect(fixture.i18n.language).toBe("zh-CN");
  expect(request).toHaveBeenCalledOnce();
});

it("keeps uncertain recovery visible in General after Header disappears without allowing a repeated write", async () => {
  const fixture = await mount();
  fixture.i18n.addResourceBundle("zh-CN", "common", enCommon);
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("Lost ACK", { status: 502 }));
  await chooseChinese();
  // The Header menu stays open on the failure with its own recovery, and its modal layer hides
  // General's from the accessibility tree until Escape closes it.
  const recovery = page.getByRole("alert").filter({ hasText: "Reload page" });
  await expect.element(recovery).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => menuItems().elements()).toHaveLength(0);
  await expect.element(recovery).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Hide Header language" }));
  await expect.poll(() => triggers().elements()).toHaveLength(1);
  await expect.element(recovery).toMatchTextContent("Reload page");
  await userEvent.click(triggers());
  await expect.element(page.getByRole("menuitemradio", { name: "中文" })).toBeVisible();
  expect(menuItems().elements().length).toBeGreaterThan(0);
  expect(
    menuItems()
      .elements()
      .every((item) => item.getAttribute("aria-disabled") === "true"),
  ).toBe(true);
  expect(request).toHaveBeenCalledOnce();
});

it("shares completion recovery after an acknowledged locale save and never offers another write", async () => {
  const fixture = await mount();
  fixture.i18n.addResourceBundle("zh-CN", "common", enCommon);
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { ...fixture.account, locale: "zh-CN" } }));
  const invalidate = vi
    .spyOn(fixture.router, "invalidate")
    .mockRejectedValue(new Error("Layout refresh failed"));
  await chooseChinese();
  await expect.element(page.getByText(enCommon.errors.completionFailed).first()).toBeVisible();
  expect(getCachedAccount(fixture.queryClient)?.locale).toBe("zh-CN");
  expect(request).toHaveBeenCalledOnce();
  expect(invalidate).toHaveBeenCalledOnce();
  await expect.poll(() => menuItems().elements().length).toBeGreaterThan(0);
  expect(
    menuItems()
      .elements()
      .every((item) => item.getAttribute("aria-disabled") === "true"),
  ).toBe(true);
});
