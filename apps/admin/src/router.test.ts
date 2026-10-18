import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { getRouter } from "./router.tsx";

// Native Auth runs with `throw: true`: get-session resolves the session or null, and rejects on failure.
const { signOut, getSession } = vi.hoisted(() => ({
  signOut: vi.fn<() => Promise<{ data: { success: boolean }; error: null }>>(async () => ({
    data: { success: true },
    error: null,
  })),
  getSession: vi.fn<() => Promise<{ session: { id: string } } | null>>(async () => null),
}));
vi.mock("#/lib/instances/auth.instance.ts", () => ({ authClient: { signOut, getSession } }));
// Node has no document navigation; session ends are observed as requested page loads.
const { startPageLoad } = vi.hoisted(() => ({ startPageLoad: vi.fn<(href: string) => void>() }));
vi.mock("#/lib/utils/page-load.util.ts", () => ({ startPageLoad }));
// Spies keep the real appearance behavior and observe its reset without initializing the singleton,
// whose first browser read the pending-theme test below depends on.
vi.mock("#/lib/instances/appearance.instance.ts", { spy: true });

const LIVE_SESSION = { session: { id: "current-cookie-session" } };

beforeEach(() => {
  signOut.mockReset();
  getSession.mockReset();
  startPageLoad.mockReset();
  vi.mocked(applyAccountAppearance).mockClear();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "admin@example.com",
  name: "Admin",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  preferences: preferencesSchema.parse({}),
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

// Stored tabs outlive a page load, so a session end must remove them.
function stubTabsStorage() {
  const storage = new Map([[TABS_STORAGE_KEY, "stored tabs"]]);
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: (key: string) => {
      storage.delete(key);
    },
  });
  return storage;
}

// What outlives the page is cleared before the single requested page load.
async function expectSessionLeft(storage: Map<string, string>, href: string) {
  await vi.waitFor(() => expect(startPageLoad).toHaveBeenCalled());
  expect(startPageLoad.mock.calls).toStrictEqual([[href]]);
  expect(storage.has(TABS_STORAGE_KEY)).toBe(false);
  const preferences = vi.mocked(applyAccountAppearance).mock;
  expect(preferences.lastCall).toStrictEqual([null]);
  expect(preferences.invocationCallOrder.at(-1)).toBeLessThan(
    startPageLoad.mock.invocationCallOrder[0] ?? 0,
  );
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
      preferences: preferencesSchema.parse({}),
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
      preferences: preferencesSchema.parse({}),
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
    preferences: preferencesSchema.parse({}),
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
  it("loads sign-in as a new page with the expired session's location after clearing its traces", async () => {
    const storage = stubTabsStorage();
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

    await expectSessionLeft(storage, "/sign-in?reason=expired&redirect=%2F%3Ftab%3Dusers");
    expect(getSession).toHaveBeenCalledOnce();
    expect(signOut).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toBeUndefined();
    expect(router.state.location.href).toBe("/?tab=users");
    queryClient.clear();
  });

  it("signs out a disabled account, then loads sign-in as a new page that explains why", async () => {
    const storage = stubTabsStorage();
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");

    await expect(
      queryClient.query({
        queryKey: ["disabled-probe"],
        queryFn: () => Promise.reject(new TenonRemoteException(TENON_ERRORS.ACCOUNT_DISABLED)),
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });

    await expectSessionLeft(storage, "/sign-in?reason=disabled");
    expect(getSession).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledOnce();
    expect(signOut.mock.invocationCallOrder[0]).toBeLessThan(
      startPageLoad.mock.invocationCallOrder[0] ?? 0,
    );
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toBeUndefined();
    queryClient.clear();
  });

  it("deduplicates concurrent query and mutation session recovery", async () => {
    const result = Promise.withResolvers<Awaited<ReturnType<typeof signOut>>>();
    signOut.mockReturnValueOnce(result.promise);
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    const error = new TenonRemoteException(TENON_ERRORS.ACCOUNT_DISABLED);
    await Promise.all([
      expect(
        queryClient.query({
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
    await vi.waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(getSession).toHaveBeenCalledOnce();
    expect(startPageLoad).not.toHaveBeenCalled();
    result.resolve({ data: { success: true }, error: null });
    await vi.waitFor(() => expect(startPageLoad).toHaveBeenCalled());
    expect(startPageLoad.mock.calls).toStrictEqual([["/sign-in?reason=disabled"]]);
    queryClient.clear();
  });

  it("keeps the original failure observable and permits manual recovery after sign-out fails", async () => {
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
    await vi.waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toStrictEqual(ACCOUNT);
    expect(startPageLoad).not.toHaveBeenCalled();
    await expect(operation.mutate()).rejects.toBe(error);
    await vi.waitFor(() => expect(startPageLoad).toHaveBeenCalled());
    expect(startPageLoad.mock.calls).toStrictEqual([["/sign-in?reason=disabled"]]);
    expect(signOut).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });

  it("keeps a live session after a stale session failure and refetches the failed query", async () => {
    const definitions = [TENON_ERRORS.UNAUTHORIZED, TENON_ERRORS.ACCOUNT_DISABLED];
    expect(definitions).toHaveLength(2);
    for (const definition of definitions) {
      getSession.mockReset();
      getSession.mockResolvedValue(LIVE_SESSION);
      const router = createClientRouter("/?tab=users");
      const { queryClient } = router.options.context;
      queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
      await router.load();
      await waitForPage(router, "/_app/");
      const queryFn = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new TenonRemoteException(definition))
        .mockResolvedValueOnce("current");
      const observer = new QueryObserver(queryClient, { queryKey: ["stale-read"], queryFn });
      const unsubscribe = observer.subscribe(() => {});

      await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("current"));

      expect(queryFn).toHaveBeenCalledTimes(2);
      expect(getSession).toHaveBeenCalledOnce();
      expect(signOut).not.toHaveBeenCalled();
      expect(startPageLoad).not.toHaveBeenCalled();
      expect(router.state.location.href).toBe("/?tab=users");
      expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toStrictEqual(ACCOUNT);
      unsubscribe();
      queryClient.clear();
    }
  });

  it("refetches once and verifies once when a live session's query keeps failing", async () => {
    getSession.mockResolvedValue(LIVE_SESSION);
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);
    const queryFn = vi.fn<() => Promise<string>>().mockRejectedValue(error);
    const observer = new QueryObserver(queryClient, { queryKey: ["rejected-read"], queryFn });
    const unsubscribe = observer.subscribe(() => {});

    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(observer.getCurrentResult().fetchStatus).toBe("idle"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(observer.getCurrentResult().error).toBe(error);
    expect(getSession).toHaveBeenCalledOnce();
    expect(signOut).not.toHaveBeenCalled();
    expect(startPageLoad).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toStrictEqual(ACCOUNT);
    unsubscribe();
    queryClient.clear();
  });

  it("verifies simultaneous session failures with one get-session request", async () => {
    const verification = Promise.withResolvers<typeof LIVE_SESSION>();
    getSession.mockReturnValueOnce(verification.promise);
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);
    const reads = ["first", "second"].map((name) => {
      const queryFn = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(name);
      const observer = new QueryObserver(queryClient, {
        queryKey: ["simultaneous", name],
        queryFn,
      });
      return { name, queryFn, observer, unsubscribe: observer.subscribe(() => {}) };
    });
    const write = new MutationObserver(queryClient, {
      mutationFn: async () => {
        throw error;
      },
    });

    await expect(write.mutate()).rejects.toBe(error);
    await vi.waitFor(() => {
      for (const read of reads) {
        expect(read.observer.getCurrentResult().error).toBe(error);
      }
    });
    expect(getSession).toHaveBeenCalledOnce();
    verification.resolve(LIVE_SESSION);

    await vi.waitFor(() => {
      for (const read of reads) {
        expect(read.observer.getCurrentResult().data).toBe(read.name);
      }
    });
    expect(reads.map((read) => read.queryFn.mock.calls.length)).toStrictEqual([2, 2]);
    expect(getSession).toHaveBeenCalledOnce();
    expect(signOut).not.toHaveBeenCalled();
    expect(startPageLoad).not.toHaveBeenCalled();
    expect(write.getCurrentResult().error).toBe(error);
    expect(router.state.location.href).toBe("/");
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toStrictEqual(ACCOUNT);
    for (const read of reads) {
      read.unsubscribe();
    }
    queryClient.clear();
  });

  it("keeps the session when get-session fails and verifies again on a later failure", async () => {
    getSession.mockRejectedValueOnce(new TenonCommunicationException("network"));
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);
    const operation = new MutationObserver(queryClient, {
      mutationFn: async () => {
        throw error;
      },
    });

    await expect(operation.mutate()).rejects.toBe(error);
    await vi.waitFor(() => expect(getSession).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(signOut).not.toHaveBeenCalled();
    expect(startPageLoad).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toStrictEqual(ACCOUNT);
    await expect(operation.mutate()).rejects.toBe(error);
    await vi.waitFor(() => expect(startPageLoad).toHaveBeenCalled());
    expect(startPageLoad.mock.calls).toStrictEqual([["/sign-in?reason=expired&redirect=%2F"]]);
    expect(getSession).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });

  it("leaves session failures of a mutation that opts out to its page without verification", async () => {
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);

    await expect(
      new MutationObserver(queryClient, {
        mutationFn: async () => {
          throw error;
        },
        meta: { sessionRecovery: false },
      }).mutate(),
    ).rejects.toBe(error);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(getSession).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    expect(startPageLoad).not.toHaveBeenCalled();
    expect(router.state.location.href).toBe("/");
    expect(queryClient.getQueryData(orpcQuery.account.me.queryKey())).toStrictEqual(ACCOUNT);
    queryClient.clear();
  });
});

it("preserves a pending account's browser theme through revalidation and applies account defaults after setup", async () => {
  const router = createClientRouter("/password-setup");
  const { APPEARANCE_CACHE_VERSION, DEFAULT_BRAND_COLORS } =
    await import("#/lib/constants/appearance.constants.ts");
  const { getAppearanceSnapshot, initializePreferences } =
    await import("#/lib/instances/appearance.instance.ts");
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
  initializePreferences();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: pending }));
  await router.load();
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  expect(getAppearanceSnapshot().canSave).toBe(false);
  await router.invalidate();
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  setCachedAccount(router.options.context.queryClient, ACCOUNT);
  await router.invalidate();
  expect(getAppearanceSnapshot().canSave).toBe(true);
  expect(getAppearanceSnapshot().preferences).toStrictEqual(ACCOUNT.preferences);
  router.options.context.queryClient.clear();
});
