import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { PERMISSION } from "@tenon/contracts/permissions";

import { clearSessionState, getCachedAccount, meQueryOptions } from "./me.api.ts";
import { useUpdateLocale } from "./update-locale.api.ts";
import { useUpdatePreferences } from "./update-preferences.api.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "de000000-0000-4000-8000-000000000001",
  email: "demo@example.test",
  name: "Demo Visitor",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  preferences: DEFAULT_APPEARANCE,
  permissions: [PERMISSION.USER.READ],
};

function mountPreferenceActions(queryClient: QueryClient) {
  const observe =
    vi.fn<
      (actions: {
        appearance: ReturnType<typeof useUpdatePreferences>;
        language: ReturnType<typeof useUpdateLocale>;
      }) => void
    >();
  function Actions() {
    observe({ appearance: useUpdatePreferences(), language: useUpdateLocale() });
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <Actions />
    </QueryClientProvider>,
  );
  const actions = observe.mock.calls[0]?.[0];
  if (!actions) {
    throw new Error("Expected mounted preference actions");
  }
  return actions;
}

const storage = new Map<string, string>();
const STORAGE_KEY = "tenon-demo-preferences-v1";

beforeEach(() => {
  storage.clear();
  vi.stubEnv("MODE", "demo");
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("remembers only local preferences across account refetch and a new signed-in cache", async () => {
  let name = ACCOUNT.name;
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(Response.json({ json: { ...ACCOUNT, name } })),
  );
  vi.stubGlobal("fetch", fetch);
  const queryClient = new QueryClient();
  await queryClient.fetchQuery(meQueryOptions);
  const { appearance, language } = mountPreferenceActions(queryClient);
  await appearance.mutateAsync({ themeMode: "dark", layout: { isBreadcrumbVisible: false } });
  await language.mutateAsync({ locale: "zh-CN" });
  await appearance.mutateAsync({ form: { hasColon: true, labelWrap: "ellipsis" } });
  await appearance.mutateAsync({ form: { hasColon: null } });

  expect(fetch).toHaveBeenCalledTimes(1);
  expect(getCachedAccount(queryClient)).toMatchObject({
    locale: "zh-CN",
    preferences: { themeMode: "dark", layout: { isBreadcrumbVisible: false } },
  });
  const stored: unknown = JSON.parse(storage.get(STORAGE_KEY) ?? "null");
  expect(stored).toStrictEqual({
    version: 1,
    locale: "zh-CN",
    preferences: getCachedAccount(queryClient)?.preferences,
  });
  expect(getCachedAccount(queryClient)?.preferences.form).toStrictEqual({ labelWrap: "ellipsis" });

  name = "Fresh server identity";
  await queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey });
  const refreshed = await queryClient.fetchQuery(meQueryOptions);
  expect(refreshed).toMatchObject({ name, locale: "zh-CN", permissions: [PERMISSION.USER.READ] });
  clearSessionState(queryClient);
  const newSession = new QueryClient();
  expect(await newSession.fetchQuery(meQueryOptions)).toStrictEqual(refreshed);
  expect(fetch).toHaveBeenCalledTimes(3);
  queryClient.clear();
  newSession.clear();
});

it("isolates two visitors' choices for the same account in separate browser stores", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(Response.json({ json: ACCOUNT })),
  );
  vi.stubGlobal("fetch", fetch);
  const firstStore = localStorage;
  const first = new QueryClient();
  await first.fetchQuery(meQueryOptions);
  const { appearance, language } = mountPreferenceActions(first);
  await language.mutateAsync({ locale: "zh-CN" });
  await appearance.mutateAsync({ themeMode: "dark" });

  const secondStore = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => secondStore.get(key) ?? null,
    setItem: (key: string, value: string) => secondStore.set(key, value),
  });
  const second = new QueryClient();
  expect(await second.fetchQuery(meQueryOptions)).toStrictEqual(ACCOUNT);
  await mountPreferenceActions(second).appearance.mutateAsync({ themeMode: "light" });
  expect(getCachedAccount(second)).toMatchObject({
    locale: "en",
    preferences: { themeMode: "light" },
  });

  vi.stubGlobal("localStorage", firstStore);
  clearSessionState(first);
  expect(await first.fetchQuery(meQueryOptions)).toMatchObject({
    locale: "zh-CN",
    preferences: { themeMode: "dark" },
  });
  expect(fetch).toHaveBeenCalledTimes(3);
  first.clear();
  second.clear();
});

it("ignores corrupt and incompatible saved values", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(() => Promise.resolve(Response.json({ json: ACCOUNT }))),
  );
  const invalidEntries = [
    "{broken",
    '{"version":2,"locale":"zh-CN"}',
    '{"version":1,"locale":"fr"}',
    '{"version":1,"preferences":{"themeMode":"bright"}}',
  ];
  expect(invalidEntries).toHaveLength(4);
  for (const entry of invalidEntries) {
    storage.set(STORAGE_KEY, entry);
    const queryClient = new QueryClient();
    expect(await queryClient.fetchQuery(meQueryOptions)).toStrictEqual(ACCOUNT);
    queryClient.clear();
  }
});

it("applies preferences for the current page when storage rejects writes", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(Response.json({ json: ACCOUNT })),
  );
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new DOMException("Storage not allowed", "SecurityError");
  });
  const queryClient = new QueryClient();
  await queryClient.fetchQuery(meQueryOptions);
  const { appearance } = mountPreferenceActions(queryClient);
  await appearance.mutateAsync({ themeMode: "dark" });
  expect(storage.size).toBe(0);
  expect(fetch).toHaveBeenCalledTimes(1);

  await queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey });
  expect((await queryClient.fetchQuery(meQueryOptions)).preferences.themeMode).toBe("dark");
  expect(fetch).toHaveBeenCalledTimes(2);
  queryClient.clear();
});
