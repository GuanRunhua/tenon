import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { PERMISSION } from "@tenon/contracts/permissions";
import { TENON_ERRORS, TenonCommunicationException } from "@tenon/exceptions";

import { getCachedAccount, meQueryOptions, setCachedAccount } from "./me.api.ts";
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
  preferences: DEFAULT_APPEARANCE,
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
  const dark = { ...ACCOUNT, preferences: { ...ACCOUNT.preferences, themeMode: "dark" } };
  const localized = { ...dark, locale: "zh-CN" };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(Response.json({ json: localized }));
  const changingAppearance = preferences.mutateAsync({ themeMode: "dark" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const changingLanguage = locale.mutateAsync({ locale: "zh-CN" });
  // The language write waits in the shared account scope until the appearance write settles.
  await vi.waitFor(() =>
    expect(
      queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state.isPaused),
    ).toStrictEqual([false, true]),
  );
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

it("keeps a preference ACK over a read begun before it and replaces an earlier read entirely", async () => {
  const cases = [
    ["appearance", "read-last"],
    ["appearance", "write-last"],
    ["locale", "read-last"],
    ["locale", "write-last"],
  ] as const;
  expect(cases).toHaveLength(4);
  for (const [kind, order] of cases) {
    const queryClient = createQueryClient({ onAuthError() {} });
    setCachedAccount(queryClient, ACCOUNT);
    const { preferences, locale } = renderMutations(queryClient);
    const read = Promise.withResolvers<Response>();
    const write = Promise.withResolvers<Response>();
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) =>
        url === "/api/rpc/account/me" ? read.promise : write.promise,
      );
    const reading = queryClient.query({ ...meQueryOptions, staleTime: 0 });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const writing =
      kind === "appearance"
        ? preferences.mutateAsync({ themeMode: "dark" })
        : locale.mutateAsync({ locale: "zh-CN" });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    // The server computes the ACK at commit, so it also carries grants changed after the read began.
    const acknowledged = {
      ...ACCOUNT,
      permissions: [PERMISSION.USER.READ],
      ...(kind === "appearance"
        ? { preferences: { ...ACCOUNT.preferences, themeMode: "dark" } }
        : { locale: "zh-CN" }),
    };
    let nameBeforeAck: string | undefined;
    if (order === "read-last") {
      nameBeforeAck = getCachedAccount(queryClient)?.name;
      write.resolve(Response.json({ json: acknowledged }));
      await writing;
      read.resolve(Response.json({ json: { ...ACCOUNT, name: "Older read" } }));
    } else {
      read.resolve(Response.json({ json: { ...ACCOUNT, name: "Earlier read" } }));
      await reading;
      nameBeforeAck = getCachedAccount(queryClient)?.name;
      write.resolve(Response.json({ json: acknowledged }));
    }
    await Promise.all([reading, writing]);
    expect(nameBeforeAck).toBe(order === "read-last" ? ACCOUNT.name : "Earlier read");
    expect(getCachedAccount(queryClient)).toStrictEqual(acknowledged);
    expect(fetch).toHaveBeenCalledTimes(2);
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

it("sends preference authentication failures to global session recovery", async () => {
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
    expect(recovery).toHaveBeenCalledExactlyOnceWith(error.code, undefined);
    queryClient.clear();
    fetch.mockRestore();
  }
});
