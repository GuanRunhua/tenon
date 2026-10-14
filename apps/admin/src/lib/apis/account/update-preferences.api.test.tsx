import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { TENON_ERRORS, TenonCommunicationException } from "@tenon/exceptions";

import { getCachedAccount, removeCachedAccount, setCachedAccount } from "./me.api.ts";
import { useUpdateLocale } from "./update-locale.api.ts";
import { useUpdatePreferences } from "./update-preferences.api.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "admin@example.test",
  name: "Admin",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  appearance: DEFAULT_APPEARANCE,
  permissions: [],
};

// Rendering the real hooks creates their native MutationObservers, without a new DOM test runtime.
function renderMutations(queryClient: QueryClient) {
  const capture =
    vi.fn<
      (mutations: {
        preferences: ReturnType<typeof useUpdatePreferences>;
        locale: ReturnType<typeof useUpdateLocale>;
      }) => void
    >();
  function MutationProbe() {
    capture({ preferences: useUpdatePreferences(), locale: useUpdateLocale() });
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MutationProbe />
    </QueryClientProvider>,
  );
  const mutations = capture.mock.calls[0]?.[0];
  if (!mutations) {
    throw new Error("Expected rendered mutations");
  }
  return mutations;
}

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

it("serializes language and appearance writes and caches the latest complete account", async () => {
  const queryClient = new QueryClient();
  setCachedAccount(queryClient, ACCOUNT);
  const { preferences, locale } = renderMutations(queryClient);
  const first = Promise.withResolvers<Response>();
  const dark = { ...ACCOUNT, appearance: { ...ACCOUNT.appearance, themeMode: "dark" } };
  const localized = { ...dark, locale: "zh-CN" };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(Response.json({ json: localized }));
  const changingAppearance = preferences.mutateAsync({ themeMode: "dark" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const changingLanguage = locale.mutateAsync({ locale: "zh-CN" });
  await Promise.resolve();
  await Promise.resolve();
  expect(fetch).toHaveBeenCalledOnce();
  first.resolve(Response.json({ json: dark }));
  await Promise.all([changingAppearance, changingLanguage]);
  expect(fetch.mock.calls.map(([url]) => url)).toStrictEqual([
    "/api/rpc/account/updatePreferences",
    "/api/rpc/account/updateLocale",
  ]);
  expect(getCachedAccount(queryClient)).toStrictEqual(localized);
  queryClient.clear();
});

it("does not resurrect a removed cache or overwrite a new login, including the same account", async () => {
  const cases = ["signed-out", "different-account", "same-account"] as const;
  expect(cases).toHaveLength(3);
  for (const kind of cases) {
    const queryClient = new QueryClient();
    setCachedAccount(queryClient, ACCOUNT);
    const { preferences } = renderMutations(queryClient);
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const writing = preferences.mutateAsync({ themeMode: "dark" });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    removeCachedAccount(queryClient);
    const replacement = {
      ...ACCOUNT,
      id: kind === "different-account" ? "019a17e4-3c4b-7000-8000-000000000002" : ACCOUNT.id,
    };
    if (kind !== "signed-out") {
      setCachedAccount(queryClient, replacement);
    }
    pending.resolve(
      Response.json({
        json: { ...ACCOUNT, appearance: { ...DEFAULT_APPEARANCE, themeMode: "dark" } },
      }),
    );
    await writing;
    expect(getCachedAccount(queryClient)).toStrictEqual(
      kind === "signed-out" ? undefined : replacement,
    );
    fetch.mockRestore();
    queryClient.clear();
  }
});

it("cancels queued preference requests when their original session has ended", async () => {
  const cases = [
    ["appearance", "signed-out"],
    ["appearance", "different-account"],
    ["appearance", "same-account"],
    ["locale", "signed-out"],
    ["locale", "different-account"],
    ["locale", "same-account"],
  ] as const;
  expect(cases).toHaveLength(6);
  for (const [kind, nextSession] of cases) {
    const queryClient = new QueryClient();
    setCachedAccount(queryClient, ACCOUNT);
    const { preferences, locale } = renderMutations(queryClient);
    const first = Promise.withResolvers<Response>();
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(Response.json({ json: ACCOUNT }));
    const writing =
      kind === "appearance"
        ? locale.mutateAsync({ locale: "zh-CN" })
        : preferences.mutateAsync({ themeMode: "dark" });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const queued =
      kind === "appearance"
        ? preferences.mutateAsync({ themeMode: "dark" })
        : locale.mutateAsync({ locale: "zh-CN" });
    const settled = queued.then(
      () => undefined,
      (error: unknown) => error,
    );
    await vi.waitFor(() => {
      expect(
        queryClient
          .getMutationCache()
          .getAll()
          .filter((mutation) => mutation.state.isPaused),
      ).toHaveLength(1);
    });
    removeCachedAccount(queryClient);
    const replacement = {
      ...ACCOUNT,
      id: nextSession === "different-account" ? "019a17e4-3c4b-7000-8000-000000000002" : ACCOUNT.id,
    };
    if (nextSession !== "signed-out") {
      setCachedAccount(queryClient, replacement);
    }
    first.resolve(Response.json({ json: ACCOUNT }));
    await writing;
    expect(await settled).toBeInstanceOf(TenonCommunicationException);
    expect(await settled).toMatchObject({ reason: "cancelled" });
    expect(fetch).toHaveBeenCalledOnce();
    expect(getCachedAccount(queryClient)).toStrictEqual(
      nextSession === "signed-out" ? undefined : replacement,
    );
    queryClient.clear();
    fetch.mockRestore();
  }
});

it("reports offline preference writes immediately instead of silently resuming them after reconnect", async () => {
  const cases = ["appearance", "locale"] as const;
  expect(cases).toHaveLength(2);
  for (const kind of cases) {
    const queryClient = new QueryClient();
    setCachedAccount(queryClient, ACCOUNT);
    const { preferences, locale } = renderMutations(queryClient);
    onlineManager.setOnline(false);
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Offline"));
    const writing =
      kind === "appearance"
        ? preferences.mutateAsync({ themeMode: "dark" })
        : locale.mutateAsync({ locale: "zh-CN" });
    const settled = writing.catch((error: unknown) => error);
    try {
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce(), { timeout: 100 });
    } finally {
      onlineManager.setOnline(true);
      await queryClient.resumePausedMutations();
    }
    expect(await settled).toBeInstanceOf(TenonCommunicationException);
    expect(fetch).toHaveBeenCalledOnce();
    queryClient.clear();
    fetch.mockRestore();
  }
});

it("does not recover the new session for a previous session's late authentication error", async () => {
  const cases = [
    ["appearance", TENON_ERRORS.UNAUTHORIZED],
    ["appearance", TENON_ERRORS.ACCOUNT_DISABLED],
    ["locale", TENON_ERRORS.UNAUTHORIZED],
    ["locale", TENON_ERRORS.ACCOUNT_DISABLED],
  ] as const;
  expect(cases).toHaveLength(4);
  for (const [kind, error] of cases) {
    const recovery = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
    const queryClient = createQueryClient({ onAuthError: recovery });
    setCachedAccount(queryClient, ACCOUNT);
    const { preferences, locale } = renderMutations(queryClient);
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const writing =
      kind === "appearance"
        ? preferences.mutateAsync({ themeMode: "dark" })
        : locale.mutateAsync({ locale: "zh-CN" });
    const settled = writing.catch((failure: unknown) => failure);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    removeCachedAccount(queryClient);
    const replacement = { ...ACCOUNT, id: "019a17e4-3c4b-7000-8000-000000000002" };
    setCachedAccount(queryClient, replacement);
    pending.resolve(
      Response.json(
        {
          json: { defined: true, code: error.code, message: error.message, data: { tenon: error } },
        },
        { status: error.code === TENON_ERRORS.UNAUTHORIZED.code ? 401 : 403 },
      ),
    );
    const failure = await settled;
    expect(recovery).not.toHaveBeenCalled();
    expect(failure).toBeInstanceOf(TenonCommunicationException);
    expect(failure).toMatchObject({ reason: "cancelled" });
    expect(getCachedAccount(queryClient)).toStrictEqual(replacement);
    queryClient.clear();
    fetch.mockRestore();
  }
});

it("still sends current-session authentication failures through global recovery", async () => {
  const cases = [
    ["appearance", TENON_ERRORS.UNAUTHORIZED],
    ["appearance", TENON_ERRORS.ACCOUNT_DISABLED],
    ["locale", TENON_ERRORS.UNAUTHORIZED],
    ["locale", TENON_ERRORS.ACCOUNT_DISABLED],
  ] as const;
  expect(cases).toHaveLength(4);
  for (const [kind, error] of cases) {
    const recovery = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
    const queryClient = createQueryClient({ onAuthError: recovery });
    setCachedAccount(queryClient, ACCOUNT);
    const { preferences, locale } = renderMutations(queryClient);
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        {
          json: { defined: true, code: error.code, message: error.message, data: { tenon: error } },
        },
        { status: error.code === TENON_ERRORS.UNAUTHORIZED.code ? 401 : 403 },
      ),
    );
    const writing =
      kind === "appearance"
        ? preferences.mutateAsync({ themeMode: "dark" })
        : locale.mutateAsync({ locale: "zh-CN" });
    await expect(writing).rejects.toMatchObject({ code: error.code });
    expect(recovery).toHaveBeenCalledExactlyOnceWith(error.code);
    queryClient.clear();
    fetch.mockRestore();
  }
});
