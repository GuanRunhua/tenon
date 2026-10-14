// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { LanguageSelector } from "#/components/locale/language-selector/language-selector.tsx";
import {
  getCachedAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { applyLocale } from "#/lib/utils/locale.util.ts";
import enCommon from "#/locales/en/common.json";
import { appearanceSchema } from "@tenon/contracts/schemas";

import { LocaleChangeProvider } from "./locale-change-provider.tsx";

let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  cache = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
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
    appearance: appearanceSchema.parse({}),
  };
  setCachedAccount(queryClient, account);
  const i18n = createI18n();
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
  const page = createRootRouteWithContext<{ queryClient: QueryClient }>()({
    beforeLoad: async () => {
      const me = getCachedAccount(queryClient) ?? null;
      await applyLocale(i18n, me?.locale ?? "en");
      return { me };
    },
    component: Page,
  });
  const router = createRouter({
    routeTree: page,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient },
    isServer: false,
    origin: "http://localhost",
    scrollRestoration: false,
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  return { account, queryClient, i18n, router };
}
function triggers() {
  return [...document.querySelectorAll<HTMLButtonElement>("button[aria-busy]")];
}
async function chooseChinese() {
  await act(async () => triggers()[0]?.click());
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find(
    (element) => element.textContent?.trim() === "中文",
  );
  if (!item) {
    throw new Error("Expected actual Chinese menu choice");
  }
  await act(async () => item.click());
}
it("shares resource-loading and pending state across Header and General with one save and one layout completion", async () => {
  const fixture = await mount();
  const loading = Promise.withResolvers<void>();
  vi.spyOn(fixture.i18n, "reloadResources").mockImplementation(async () => {
    await loading.promise;
    fixture.i18n.addResourceBundle("zh-CN", "common", enCommon);
  });
  const response = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  await chooseChinese();
  expect(triggers()).toHaveLength(2);
  expect(
    triggers().every((button) => button.disabled && button.getAttribute("aria-busy") === "true"),
  ).toBe(true);
  expect(request).not.toHaveBeenCalled();
  await act(async () => triggers()[1]?.click());
  await act(async () => loading.resolve());
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(triggers().every((button) => button.disabled)).toBe(true);
  await act(async () =>
    response.resolve(Response.json({ json: { ...fixture.account, locale: "zh-CN" } })),
  );
  await vi.waitFor(() => expect(triggers().every((button) => !button.disabled)).toBe(true));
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
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Reload"),
  );
  const hide = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Hide Header language",
  );
  await act(async () => hide?.click());
  expect(triggers()).toHaveLength(1);
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Reload");
  await act(async () => triggers()[0]?.click());
  expect(
    [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].every(
      (item) => item.getAttribute("aria-disabled") === "true",
    ),
  ).toBe(true);
  expect(request).toHaveBeenCalledOnce();
});
it("discards retired same-account locale writes without refreshing the new owner", async () => {
  const fixture = await mount();
  fixture.i18n.addResourceBundle("zh-CN", "common", enCommon);
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  await chooseChinese();
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  await act(async () => {
    removeCachedAccount(fixture.queryClient);
    setCachedAccount(fixture.queryClient, fixture.account);
  });
  await act(async () =>
    pending.resolve(Response.json({ json: { ...fixture.account, locale: "zh-CN" } })),
  );
  await vi.waitFor(() => expect(triggers().every((button) => !button.disabled)).toBe(true));
  expect(invalidate).not.toHaveBeenCalled();
  expect(fixture.i18n.language).toBe("en");
  expect(getCachedAccount(fixture.queryClient)?.locale).toBe("en");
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
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(enCommon.errors.completionFailed),
  );
  expect(getCachedAccount(fixture.queryClient)?.locale).toBe("zh-CN");
  expect(request).toHaveBeenCalledOnce();
  expect(invalidate).toHaveBeenCalledOnce();
  expect(
    [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].every(
      (item) => item.getAttribute("aria-disabled") === "true",
    ),
  ).toBe(true);
});
