// Central session recovery: an authentication failure checks the session once, a live session
// refetches the failed queries and an ended one leaves through a new page load.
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
// Spies keep the real appearance behavior and observe its reset at each session end.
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

// Match the producer's current envelope so recovery tests also cross the real client adapter.
function rejectRpc(code: typeof TENON_ERRORS.UNAUTHORIZED.code, status: number) {
  return Response.json(
    { json: { defined: false, code, message: code, data: { tenon: TENON_ERRORS[code] } } },
    { status },
  );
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

  it("refetches a query whose session failure arrives while recovery refetches another", async () => {
    getSession.mockResolvedValue(LIVE_SESSION);
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);
    const firstRefetch = Promise.withResolvers<string>();
    const fetchFirstQuery = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(error)
      .mockReturnValueOnce(firstRefetch.promise);
    const first = new QueryObserver(queryClient, {
      queryKey: ["late", "first"],
      queryFn: fetchFirstQuery,
    });
    const unsubscribeFirst = first.subscribe(() => {});
    // Recovery is now waiting for the first query's refetch.
    await vi.waitFor(() => expect(fetchFirstQuery).toHaveBeenCalledTimes(2));
    const fetchSecondQuery = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("second");
    const second = new QueryObserver(queryClient, {
      queryKey: ["late", "second"],
      queryFn: fetchSecondQuery,
    });
    const unsubscribeSecond = second.subscribe(() => {});
    await vi.waitFor(() => expect(second.getCurrentResult().error).toBe(error));

    firstRefetch.resolve("first");

    // The second refetch starts only after the first one settles.
    await vi.waitFor(() => expect(second.getCurrentResult().data).toBe("second"));
    expect(first.getCurrentResult().data).toBe("first");
    expect(fetchFirstQuery).toHaveBeenCalledTimes(2);
    expect(fetchSecondQuery).toHaveBeenCalledTimes(2);
    expect(getSession).toHaveBeenCalledOnce();
    expect(startPageLoad).not.toHaveBeenCalled();
    unsubscribeFirst();
    unsubscribeSecond();
    queryClient.clear();
  });

  it("starts a new session check for a failure reported after a recovery ends", async () => {
    getSession.mockResolvedValue(LIVE_SESSION);
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("current");
    const observer = new QueryObserver(queryClient, { queryKey: ["ended-recovery"], queryFn });
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("current"));
    expect(getSession).toHaveBeenCalledOnce();

    await expect(
      new MutationObserver(queryClient, {
        mutationFn: async () => {
          throw error;
        },
      }).mutate(),
    ).rejects.toBe(error);

    await vi.waitFor(() => expect(getSession).toHaveBeenCalledTimes(2));
    expect(startPageLoad).not.toHaveBeenCalled();
    unsubscribe();
    queryClient.clear();
  });

  it("invalidates a query unmounted during recovery without reading it, and reads it when mounted again", async () => {
    const verification = Promise.withResolvers<typeof LIVE_SESSION>();
    getSession.mockReturnValueOnce(verification.promise);
    const router = createClientRouter("/");
    const { queryClient } = router.options.context;
    queryClient.setQueryData(orpcQuery.account.me.queryKey(), ACCOUNT);
    await router.load();
    await waitForPage(router, "/_app/");
    const error = new TenonRemoteException(TENON_ERRORS.UNAUTHORIZED);
    const queryKey = ["unmounted-read"];
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("current");
    const observer = new QueryObserver(queryClient, { queryKey, queryFn });
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(observer.getCurrentResult().error).toBe(error));
    unsubscribe();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    verification.resolve(LIVE_SESSION);

    await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey, exact: true }));
    // The invalidation settles once any refetch it started has finished.
    await invalidate.mock.results[0]?.value;
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
    expect(queryFn).toHaveBeenCalledOnce();
    const remounted = new QueryObserver(queryClient, { queryKey, queryFn });
    const unsubscribeRemounted = remounted.subscribe(() => {});
    await vi.waitFor(() => expect(remounted.getCurrentResult().data).toBe("current"));
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(getSession).toHaveBeenCalledOnce();
    unsubscribeRemounted();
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
