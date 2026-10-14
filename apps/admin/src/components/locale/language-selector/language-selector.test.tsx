import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { i18n } from "i18next";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import type * as DropdownMenuModule from "#/components/ui/dropdown-menu.tsx";
import {
  getCachedAccount,
  meQueryOptions,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { applyLocale } from "#/lib/utils/locale.util.ts";
import enCommon from "#/locales/en/common.json";

import { LanguageSelector } from "./language-selector.tsx";

const { captureChoice } = vi.hoisted(() => ({
  captureChoice: vi.fn<(choose: (value: unknown) => void) => void>(),
}));

// Expose the real selector's event handler in the existing Node renderer; portal geometry belongs to browser QA.
vi.mock("#/components/ui/dropdown-menu.tsx", async (importOriginal) => {
  const original = await importOriginal<typeof DropdownMenuModule>();
  return {
    ...original,
    DropdownMenuContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
    DropdownMenuRadioGroup: ({ onValueChange }: { onValueChange: (value: unknown) => void }) => {
      captureChoice(onValueChange);
      return null;
    },
  };
});

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "locale@example.test",
  name: "Locale",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  appearance: DEFAULT_APPEARANCE,
  permissions: [],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  captureChoice.mockClear();
});

// Route context and identity come from the real account cache, just as in the application layouts.
async function renderSelector(source: "account" | "guest" | "pending") {
  const queryClient = new QueryClient();
  if (source === "guest") {
    queryClient.getQueryCache().build(queryClient, meQueryOptions);
  } else {
    setCachedAccount(queryClient, {
      ...ACCOUNT,
      isPasswordSetupRequired: source === "pending",
    });
  }
  const i18n = createI18n();
  const root = createRootRouteWithContext<{ queryClient: QueryClient; i18n: i18n }>()({
    component: Outlet,
  });
  const page = createRoute({
    getParentRoute: () => root,
    path: "/",
    beforeLoad: async () => {
      const me = getCachedAccount(queryClient) ?? null;
      await applyLocale(i18n, me?.locale ?? "en");
      return { me };
    },
    component: LanguageSelector,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient, i18n },
    origin: "http://localhost",
    scrollRestoration: false,
    isServer: false,
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
      </QueryClientProvider>
    ),
  });
  await router.load();
  const loading = Promise.withResolvers<void>();
  const load = vi.spyOn(i18n, "reloadResources").mockImplementation(async () => {
    await loading.promise;
    i18n.addResourceBundle("zh-CN", "common", enCommon);
  });
  renderToStaticMarkup(<RouterProvider router={router} />);
  const choose = captureChoice.mock.calls.at(-1)?.[0];
  if (!choose) {
    throw new Error("Expected the rendered language selector");
  }
  return { choose, queryClient, i18n, loading, load, router };
}

it.each([
  ["account", "different-account"],
  ["account", "same-account"],
  ["guest", "different-account"],
  ["pending", "different-account"],
  ["pending", "same-account"],
] as const)(
  "discards a %s language choice when resource loading outlives a %s login",
  async (source, login) => {
    const storage = { getItem: () => null, setItem: vi.fn<Storage["setItem"]>() };
    vi.stubGlobal("localStorage", storage);
    const { choose, queryClient, i18n, loading, load } = await renderSelector(source);
    const replacement = {
      ...ACCOUNT,
      id: login === "same-account" ? ACCOUNT.id : "019a17e4-3c4b-7000-8000-000000000002",
    };
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ json: { ...replacement, locale: "zh-CN" } }));
    choose("zh-CN");
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    removeCachedAccount(queryClient);
    setCachedAccount(queryClient, replacement);
    storage.setItem.mockClear();
    loading.resolve();
    // Let the resolved chunk and its actual component continuation settle before checking absence of writes.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(fetch).not.toHaveBeenCalled();
    expect(i18n.language).toBe("en");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(getCachedAccount(queryClient)).toStrictEqual(replacement);
    queryClient.clear();
  },
);

it.each(["account", "guest", "pending"] as const)(
  "still applies a %s language choice while its session is current",
  async (source) => {
    const storage = { getItem: () => null, setItem: vi.fn<Storage["setItem"]>() };
    vi.stubGlobal("localStorage", storage);
    const { choose, queryClient, i18n, loading } = await renderSelector(source);
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ json: { ...ACCOUNT, locale: "zh-CN" } }));
    choose("zh-CN");
    loading.resolve();
    await vi.waitFor(() => expect(i18n.language).toBe("zh-CN"));
    expect(fetch).toHaveBeenCalledTimes(source === "account" ? 1 : 0);
    expect(storage.setItem).toHaveBeenLastCalledWith("tenon.locale", "zh-CN");
    queryClient.clear();
  },
);

it.each(["different-account", "same-account", "signed-out"] as const)(
  "does not refresh the layout after a previous session's language save resolves during %s",
  async (login) => {
    const storage = { getItem: () => null, setItem: vi.fn<Storage["setItem"]>() };
    vi.stubGlobal("localStorage", storage);
    const { choose, queryClient, i18n, loading, router } = await renderSelector("account");
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const invalidate = vi.spyOn(router, "invalidate");
    choose("zh-CN");
    loading.resolve();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    removeCachedAccount(queryClient);
    const replacement = {
      ...ACCOUNT,
      id: login === "different-account" ? "019a17e4-3c4b-7000-8000-000000000002" : ACCOUNT.id,
    };
    if (login !== "signed-out") {
      setCachedAccount(queryClient, replacement);
    }
    storage.setItem.mockClear();
    pending.resolve(Response.json({ json: { ...ACCOUNT, locale: "zh-CN" } }));
    await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(invalidate).not.toHaveBeenCalled();
    expect(i18n.language).toBe("en");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
    expect(getCachedAccount(queryClient)).toStrictEqual(
      login === "signed-out" ? undefined : replacement,
    );
    queryClient.clear();
  },
);
