import { MutationObserver } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { getRouter } from "./router.tsx";

const { signOut } = vi.hoisted(() => ({
  signOut: vi.fn<() => Promise<{ data: { success: boolean }; error: null }>>(async () => ({
    data: { success: true },
    error: null,
  })),
}));
vi.mock("#/lib/instances/auth.instance.ts", () => ({ authClient: { signOut } }));

beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} }));
afterEach(() => vi.unstubAllGlobals());

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "admin@example.com",
  name: "Admin",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  appearance: appearanceSchema.parse({}),
  locale: "zh-CN",
  permissions: [],
};

function createClientRouter(path: string) {
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: [path] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  return router;
}

// Match the producer's current envelope so route tests also cross the real client adapter.
function rejectRpc(code: typeof TENON_ERRORS.UNAUTHORIZED.code, status: number) {
  return Response.json(
    { json: { defined: false, code, message: code, data: { tenon: TENON_ERRORS[code] } } },
    { status },
  );
}

// The router parses search into a null-prototype object; copy it so strict equality still
// distinguishes absent keys.
function readSearch(router: ReturnType<typeof getRouter>) {
  return { ...router.state.location.search };
}

async function waitForPage(router: ReturnType<typeof getRouter>, routeId: string) {
  await vi.waitFor(() => {
    expect(router.state.matches.at(-1)).toMatchObject({ routeId, status: "success" });
  });
}

describe("current-user route context", () => {
  it("waits for the first account request before resolving application context", async () => {
    const router = getRouter();
    router.update({
      context: router.options.context,
      history: createMemoryHistory({ initialEntries: ["/"] }),
      origin: "http://localhost",
      isServer: false,
      scrollRestoration: false,
    });
    const me: Awaited<ReturnType<typeof orpcClient.account.me>> = {
      id: "019a17e4-3c4b-7000-8000-000000000001",
      email: "admin@example.com",
      name: "Admin",
      lastSignInAt: null,
      isPasswordSetupRequired: false,
      isSuperAdmin: false,
      appearance: appearanceSchema.parse({}),
      locale: "zh-CN",
      permissions: [],
    };
    const response = Promise.withResolvers<Response>();
    const fetchMe = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
    const loading = router.load();

    await vi.waitFor(() => expect(fetchMe).toHaveBeenCalledOnce());
    expect(router.state.matches.find((match) => match.routeId === "/_app")?.status).not.toBe(
      "success",
    );
    response.resolve(Response.json({ json: me }));
    await loading;

    expect(fetchMe.mock.calls[0]?.[0]).toBe("/api/rpc/account/me");
    const appMatch = router.state.matches.find((match) => match.routeId === "/_app");
    expect(appMatch?.status).toBe("success");
    expect(appMatch?.context.me).toStrictEqual(me);
    expect(router.options.context.i18n.language).toBe("zh-CN");
    router.options.context.queryClient.clear();
  });

  it("loads the contract-shaped account from the query cache", async () => {
    const router = getRouter();
    router.update({
      context: router.options.context,
      history: createMemoryHistory({ initialEntries: ["/"] }),
      origin: "http://localhost",
      isServer: false,
      scrollRestoration: false,
    });
    const me: Awaited<ReturnType<typeof orpcClient.account.me>> = {
      id: "019a17e4-3c4b-7000-8000-000000000001",
      email: "admin@example.com",
      name: "Admin",
      lastSignInAt: null,
      isPasswordSetupRequired: false,
      isSuperAdmin: false,
      appearance: appearanceSchema.parse({}),
      locale: "zh-CN",
      permissions: [],
    };
    router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), me);

    await router.load();

    const appMatch = router.state.matches.find((match) => match.routeId === "/_app");
    expect(appMatch?.context.me).toStrictEqual(me);
    expect(router.options.context.i18n.language).toBe("zh-CN");
    expect(router.state.matches[1]?.status).toBe("success");
    router.options.context.queryClient.clear();
  });

  it("sends a signed-out visit to sign-in with its location and no expiry notice", async () => {
    const router = createClientRouter("/?tab=users");
    const fetchMe = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => rejectRpc("UNAUTHORIZED", 401));

    await router.load();

    await waitForPage(router, "/_guest/sign-in");
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(readSearch(router)).toStrictEqual({ redirect: "/?tab=users" });
    const guestMatch = router.state.matches.find((match) => match.routeId === "/_guest");
    expect(guestMatch?.context.me).toBeNull();
    expect(new Set(fetchMe.mock.calls.map(([url]) => url))).toStrictEqual(
      new Set(["/api/rpc/account/me"]),
    );
    router.options.context.queryClient.clear();
  });

  it("preserves unexpected account failures as route errors", async () => {
    const router = getRouter();
    router.update({
      context: router.options.context,
      history: createMemoryHistory({ initialEntries: ["/"] }),
      origin: "http://localhost",
      isServer: false,
      scrollRestoration: false,
    });
    const error = new TenonRemoteException(TENON_ERRORS.INTERNAL_SERVER_ERROR);
    vi.spyOn(router.options.context.queryClient, "query").mockRejectedValue(error);

    await router.load();

    expect(router.state.matches[1]?.status).toBe("error");
    expect(router.state.matches[1]?.error).toBe(error);
    router.options.context.queryClient.clear();
  });

  it("does not query a user while prerendering the SPA shell", async () => {
    const router = getRouter();
    router.update({
      context: router.options.context,
      history: createMemoryHistory({ initialEntries: ["/"] }),
      isServer: true,
      isShell: true,
    });
    const loadMe = vi.spyOn(router.options.context.queryClient, "query");

    await router.load();

    expect(loadMe).not.toHaveBeenCalled();
    expect(router.options.context.i18n.language).toBe("en");
    expect(router.state.matches[0]?.status).toBe("success");
    expect(router.state.matches[1]?.routeId).toBe("/_app");
    expect(router.state.matches[1]?.status).toBe("pending");
    router.options.context.queryClient.clear();
  });
});

it("uses validated browser language for guests and keeps router instances isolated", async () => {
  for (const remembered of ["zh-CN", "en", "invalid", null]) {
    const storage = {
      getItem: vi.fn<Storage["getItem"]>(() => remembered),
      setItem: vi.fn<Storage["setItem"]>(),
    };
    vi.stubGlobal("localStorage", storage);
    const router = getRouter();
    router.update({
      context: router.options.context,
      history: createMemoryHistory({ initialEntries: ["/"] }),
      origin: "http://localhost",
      isServer: false,
      scrollRestoration: false,
    });
    expect(storage.getItem).not.toHaveBeenCalled();
    vi.spyOn(router.options.context.queryClient, "query").mockRejectedValue(
      new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED),
    );
    await router.load();
    await waitForPage(router, "/_guest/sign-in");
    expect(router.options.context.i18n.language).toBe(remembered === "zh-CN" ? "zh-CN" : "en");
    expect(getRouter().options.context.i18n.language).toBe("en");
    router.options.context.queryClient.clear();
  }
});

it("applies account language over browser memory and refreshes route context from replaced static data", async () => {
  const storage = {
    getItem: vi.fn<Storage["getItem"]>(() => "zh-CN"),
    setItem: vi.fn<Storage["setItem"]>(),
  };
  vi.stubGlobal("localStorage", storage);
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  const me: Awaited<ReturnType<typeof orpcClient.account.me>> = {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    email: "admin@example.com",
    name: "Admin",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    appearance: appearanceSchema.parse({}),
    locale: "en",
    permissions: [],
  };
  const fetchMe = vi.spyOn(globalThis, "fetch");
  router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), me);
  await router.load();
  expect(router.options.context.i18n.language).toBe("en");
  expect(storage.setItem).toHaveBeenLastCalledWith("tenon.locale", "en");
  const updated: typeof me = { ...me, locale: "zh-CN" };
  router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), updated);
  await router.invalidate();
  expect(router.state.matches.find((match) => match.routeId === "/_app")?.context.me).toStrictEqual(
    updated,
  );
  expect(router.options.context.i18n.language).toBe("zh-CN");
  expect(fetchMe).not.toHaveBeenCalled();
  expect(storage.setItem).toHaveBeenLastCalledWith("tenon.locale", "zh-CN");
  router.options.context.queryClient.clear();
});

it("does not read browser memory during prerendering and tolerates blocked browser storage", async () => {
  const storage = {
    getItem: vi.fn<Storage["getItem"]>(() => {
      throw new Error("Blocked");
    }),
    setItem: vi.fn<Storage["setItem"]>(() => {
      throw new Error("Blocked");
    }),
  };
  vi.stubGlobal("localStorage", storage);
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    isServer: true,
    isShell: true,
  });
  await router.load();
  expect(storage.getItem).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
  router.update({
    context: router.options.context,
    isServer: false,
    isShell: false,
    origin: "http://localhost",
    scrollRestoration: false,
  });
  vi.spyOn(router.options.context.queryClient, "query").mockRejectedValue(
    new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED),
  );
  await router.load();
  await waitForPage(router, "/_guest/sign-in");
  expect(router.options.context.i18n.language).toBe("en");
  router.options.context.queryClient.clear();
});

describe("sign-in routing", () => {
  it("sends an account pending password setup from the application to password setup", async () => {
    const pending = { ...ACCOUNT, isPasswordSetupRequired: true };
    const router = createClientRouter("/?tab=users");
    router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), pending);

    await router.load();

    await waitForPage(router, "/_guest/password-setup");
    expect(router.state.location.pathname).toBe("/password-setup");
    expect(readSearch(router)).toStrictEqual({ redirect: "/?tab=users" });
    const setupMatch = router.state.matches.find(
      (match) => match.routeId === "/_guest/password-setup",
    );
    expect(setupMatch?.context.me).toStrictEqual(pending);
    expect(router.options.context.i18n.language).toBe("zh-CN");
    router.options.context.queryClient.clear();
  });

  it("returns a signed-in account from guest pages to its safe return location", async () => {
    const cases = [
      ["/sign-in?redirect=%2F%3Ftab%3Dusers", "/?tab=users"],
      ["/sign-in?redirect=%2F%2Fevil.example", "/"],
      ["/sign-in?redirect=https%3A%2F%2Fevil.example", "/"],
      ["/sign-in?redirect=%2F.%2F%2Fevil.example", "/"],
      ["/sign-in?redirect=%2Fforgot-password", "/"],
      ["/forgot-password", "/"],
      ["/reset-password?token=abc", "/"],
      ["/password-setup?redirect=%2F%3Ftab%3Dusers", "/?tab=users"],
    ] as const;
    expect(cases).toHaveLength(8);
    for (const [path, destination] of cases) {
      const router = createClientRouter(path);
      router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);

      await router.load();

      await waitForPage(router, "/_app/");
      expect(router.state.location.href).toBe(destination);
      router.options.context.queryClient.clear();
    }
  });

  it("sends an account pending password setup from other guest pages to password setup", async () => {
    const pending = { ...ACCOUNT, isPasswordSetupRequired: true };
    const paths = ["/sign-in?redirect=%2F%3Ftab%3Dusers", "/forgot-password", "/reset-password"];
    expect(paths).toHaveLength(3);
    for (const path of paths) {
      const router = createClientRouter(path);
      router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), pending);

      await router.load();

      await waitForPage(router, "/_guest/password-setup");
      expect(readSearch(router)).toStrictEqual(
        path.includes("redirect") ? { redirect: "/?tab=users" } : {},
      );
      router.options.context.queryClient.clear();
    }
  });

  it("keeps guests on guest pages and sends them from password setup to sign-in", async () => {
    const cases = [
      ["/sign-in?reason=expired", "/_guest/sign-in", { reason: "expired" }],
      ["/forgot-password", "/_guest/forgot-password", {}],
      ["/reset-password?token=abc", "/_guest/reset-password", { token: "abc" }],
      [
        "/password-setup?redirect=%2F%3Ftab%3Dusers",
        "/_guest/sign-in",
        { redirect: "/?tab=users" },
      ],
    ] as const;
    expect(cases).toHaveLength(4);
    for (const [path, routeId, search] of cases) {
      const router = createClientRouter(path);
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => rejectRpc("UNAUTHORIZED", 401));

      await router.load();

      await waitForPage(router, routeId);
      expect(readSearch(router)).toStrictEqual(search);
      router.options.context.queryClient.clear();
    }
  });
});

describe("session lifecycle", () => {
  it("returns an expired session to sign-in with its location and removes the cached account", async () => {
    const router = createClientRouter("/?tab=users");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rejectRpc("UNAUTHORIZED", 401));

    await expect(
      new MutationObserver(queryClient, orpcQuery.account.updateLocale.mutationOptions()).mutate({
        locale: "en",
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    await waitForPage(router, "/_guest/sign-in");
    expect(readSearch(router)).toStrictEqual({
      reason: "expired",
      redirect: "/?tab=users",
    });
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toBeUndefined();
    expect(
      router.state.matches.find((match) => match.routeId === "/_guest")?.context.me,
    ).toBeNull();
    queryClient.clear();
  });

  it("signs out a disabled account, removes the cached account and explains why", async () => {
    signOut.mockClear();
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rejectRpc("UNAUTHORIZED", 401));

    await expect(
      queryClient.fetchQuery({
        queryKey: ["disabled-probe"],
        queryFn: () => Promise.reject(new TenonRemoteException(TENON_ERRORS.ACCOUNT_DISABLED)),
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });

    await waitForPage(router, "/_guest/sign-in");
    expect(signOut).toHaveBeenCalledOnce();
    expect(readSearch(router)).toStrictEqual({ reason: "disabled" });
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toBeUndefined();
    queryClient.clear();
  });

  it("deduplicates concurrent query and mutation session recovery", async () => {
    signOut.mockClear();
    const result = Promise.withResolvers<Awaited<ReturnType<typeof signOut>>>();
    signOut.mockReturnValueOnce(result.promise);
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    const error = new TenonRemoteException(TENON_ERRORS.ACCOUNT_DISABLED);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rejectRpc("UNAUTHORIZED", 401));
    await Promise.all([
      expect(
        queryClient.fetchQuery({
          queryKey: ["concurrent-disabled"],
          queryFn: async () => {
            throw error;
          },
        }),
      ).rejects.toBe(error),
      expect(
        new MutationObserver(queryClient, {
          mutationFn: async () => {
            throw error;
          },
        }).mutate(),
      ).rejects.toBe(error),
    ]);
    expect(signOut).toHaveBeenCalledOnce();
    result.resolve({ data: { success: true }, error: null });
    await waitForPage(router, "/_guest/sign-in");
    expect(readSearch(router)).toStrictEqual({ reason: "disabled" });
    queryClient.clear();
  });

  it("keeps the original failure observable and permits manual recovery after sign-out fails", async () => {
    signOut.mockClear();
    signOut.mockRejectedValueOnce(new TypeError("recovery failure"));
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    const error = new TenonRemoteException(TENON_ERRORS.ACCOUNT_DISABLED);
    const operation = new MutationObserver(queryClient, {
      mutationFn: async () => {
        throw error;
      },
    });
    await expect(operation.mutate()).rejects.toBe(error);
    expect(operation.getCurrentResult().error).toBe(error);
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toStrictEqual(ACCOUNT);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => rejectRpc("UNAUTHORIZED", 401));
    await expect(operation.mutate()).rejects.toBe(error);
    await waitForPage(router, "/_guest/sign-in");
    expect(signOut).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });
});

it("preserves a pending account's browser theme through revalidation and applies account defaults after setup", async () => {
  const router = createClientRouter("/password-setup");
  const { APPEARANCE_CACHE_VERSION, DEFAULT_BRAND_COLORS } =
    await import("#/lib/constants/appearance.constants.ts");
  const { getAppearanceSnapshot } = await import("#/lib/instances/appearance.instance.ts");
  const { setCachedAccount } = await import("#/lib/apis/account/me.api.ts");
  const pending = { ...ACCOUNT, isPasswordSetupRequired: true };
  vi.stubGlobal("localStorage", {
    getItem: (key: string) =>
      key === "tenon.appearance"
        ? JSON.stringify({
            version: APPEARANCE_CACHE_VERSION,
            themeMode: "dark",
            brandColor: "#245fd4",
            css: DEFAULT_BRAND_COLORS.css,
          })
        : null,
    setItem: () => {},
  });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("document", {
    documentElement: {
      dataset: {},
      classList: { toggle: () => {} },
      style: { colorScheme: "", setProperty: () => {}, removeProperty: () => {}, fontSize: "" },
    },
  });
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: pending }));
  await router.load();
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  expect(getAppearanceSnapshot().canSave).toBe(false);
  await router.invalidate();
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  setCachedAccount(router.options.context.queryClient, ACCOUNT);
  await router.invalidate();
  expect(getAppearanceSnapshot().canSave).toBe(true);
  expect(getAppearanceSnapshot().appearance).toStrictEqual(ACCOUNT.appearance);
  router.options.context.queryClient.clear();
});
