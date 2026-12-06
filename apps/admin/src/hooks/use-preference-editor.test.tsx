import { createMemoryHistory, RouterContextProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { getCachedAccount, leaveSession, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import {
  APPEARANCE_COMMIT_DELAY,
  DEFAULT_APPEARANCE,
} from "#/lib/constants/appearance.constants.ts";
import {
  applyAccountAppearance,
  getAppearanceSnapshot,
  appearanceStore,
} from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { getRouter } from "#/router.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";

import { usePreferenceEditor } from "./use-preference-editor.ts";

// Node has no document navigation; a session end is observed as a requested page load.
const { startPageLoad } = vi.hoisted(() => ({ startPageLoad: vi.fn<(href: string) => void>() }));
vi.mock("#/lib/utils/page-load.util.ts", () => ({ startPageLoad }));

// Seed the real account cache and browser store; only browser APIs and the navigation outcome are fixtures.
function renderChangeHook(isGuest = false) {
  const router = getRouter();
  const account: Awaited<ReturnType<typeof orpcClient.account.me>> = {
    id: crypto.randomUUID(),
    email: "appearance@example.test",
    name: "Appearance",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    preferences: DEFAULT_APPEARANCE,
    permissions: [],
  };
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({
      matches: query.includes("reduced-motion"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
  vi.stubGlobal("document", {
    documentElement: {
      dataset: {},
      classList: { toggle: () => {} },
      style: {
        colorScheme: "",
        setProperty: () => {},
        removeProperty: () => {},
        tokens: { typography: { rootFontSizePx: "" } },
      },
    },
  });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const queryClient = router.options.context.queryClient;
  if (!isGuest) {
    setCachedAccount(queryClient, account);
  }
  applyAccountAppearance(isGuest ? null : account);
  const capture = vi.fn<(hook: ReturnType<typeof usePreferenceEditor>) => void>();
  function ChangeProbe() {
    capture(usePreferenceEditor());
    return null;
  }
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <ChangeProbe />
    </RouterContextProvider>,
  );
  const hook = capture.mock.calls[0]?.[0];
  if (!hook) {
    throw new Error("Expected the appearance hook");
  }
  const invalidate = vi.spyOn(router, "invalidate").mockResolvedValue(undefined);
  return { ...hook, queryClient, account, invalidate, router };
}

afterEach(() => {
  applyAccountAppearance(null);
  startPageLoad.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const APPEARANCE_SAVE_PATHS = ["immediate", "continuous"] as const;

it.each(APPEARANCE_SAVE_PATHS)(
  "saves %s layout preferences without rerunning the active page or layout",
  async (path) => {
    expect(APPEARANCE_SAVE_PATHS).toHaveLength(2);
    const { update, preview, commit, account, queryClient, invalidate, router } =
      renderChangeHook();
    invalidate.mockRestore();
    router.update({
      context: router.options.context,
      history: createMemoryHistory({ initialEntries: ["/"] }),
      origin: "http://localhost",
      isServer: false,
      scrollRestoration: false,
    });
    const appRoute = router.routesById["/_app"];
    const homeRoute = router.routesById["/_app/"];
    const beforeLoad = vi.spyOn(appRoute.options, "beforeLoad");
    const originalLoader = homeRoute.options.loader;
    // A real page loader makes a preference-triggered refresh observable without adding a production seam.
    const loader = vi.fn<() => Promise<null>>(async () => null);
    homeRoute.options.loader = loader;
    try {
      await router.load();
      expect(router.state.matches.at(-1)?.status).toBe("success");
      expect(beforeLoad).toHaveBeenCalledOnce();
      expect(loader).toHaveBeenCalledOnce();
      const location = router.state.location;
      const saved = {
        ...account,
        preferences: {
          ...account.preferences,
          layout: {
            ...account.preferences.layout,
            ...(path === "immediate" ? { isBreadcrumbVisible: false } : { tabMaxWidth: 248 }),
          },
        },
      };
      const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: saved }));
      if (path === "immediate") {
        await update({ layout: { isBreadcrumbVisible: false } }, { kind: "immediate" });
      } else {
        preview({ layout: { tabMaxWidth: 248 } });
        await commit();
      }
      expect(fetch).toHaveBeenCalledOnce();
      expect(getCachedAccount(queryClient)).toStrictEqual(saved);
      expect(getAppearanceSnapshot().preferences).toStrictEqual(saved.preferences);
      expect(router.state.location).toStrictEqual(location);
      expect({
        layoutLoads: beforeLoad.mock.calls.length,
        pageLoads: loader.mock.calls.length,
      }).toStrictEqual({ layoutLoads: 1, pageLoads: 1 });
    } finally {
      homeRoute.options.loader = originalLoader;
      queryClient.clear();
    }
  },
);

it("previews continuous values and deduplicates idle, release and close commits", async () => {
  vi.useFakeTimers();
  const { preview, commit, account, queryClient } = renderChangeHook();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: {
        ...account,
        preferences: {
          ...account.preferences,
          tokens: {
            ...account.preferences.tokens,
            colors: { ...account.preferences.tokens.colors, primary: "#108846" },
          },
        },
      },
    }),
  );
  preview({ tokens: { colors: { primary: "#ce2854" } } });
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY - 100);
  preview({ tokens: { colors: { primary: "#108846" } } });
  expect(getAppearanceSnapshot().preferences.tokens.colors.primary).toBe("#108846");
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY - 1);
  expect(fetch).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await commit();
  await commit();
  expect(fetch).toHaveBeenCalledOnce();
  expect(getCachedAccount(queryClient)?.preferences.tokens.colors.primary).toBe("#108846");
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  queryClient.clear();
});

it("keeps a newer preview through a late acknowledgement and saves only the latest intent", async () => {
  const { preview, commit, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  preview({ tokens: { colors: { primary: "#ce2854" } } });
  const first = commit();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  preview({ tokens: { colors: { primary: "#7d40c8" } } });
  preview({ layout: { tabMaxWidth: 248 }, tokens: { colors: { primary: "#108846" } } });
  const closing = commit();
  const observed: string[] = [];
  const { appearanceStore } = await import("#/lib/instances/appearance.instance.ts");
  const unsubscribe = appearanceStore.subscribe(() =>
    observed.push(getAppearanceSnapshot().preferences.tokens.colors.primary),
  );
  const final = {
    ...account,
    locale: "zh-CN" as const,
    preferences: {
      ...account.preferences,
      layout: { ...account.preferences.layout, tabMaxWidth: 248 },
      tokens: {
        ...account.preferences.tokens,
        colors: { ...account.preferences.tokens.colors, primary: "#108846" },
      },
    },
  };
  fetch.mockResolvedValueOnce(Response.json({ json: final }));
  pending.resolve(
    Response.json({
      json: {
        ...account,
        preferences: {
          ...account.preferences,
          tokens: {
            ...account.preferences.tokens,
            colors: { ...account.preferences.tokens.colors, primary: "#ce2854" },
          },
        },
      },
    }),
  );
  await Promise.all([first, closing]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(observed).not.toContain("#ce2854");
  expect(getCachedAccount(queryClient)).toStrictEqual(final);
  expect(getAppearanceSnapshot().preferences).toStrictEqual(final.preferences);
  unsubscribe();
  queryClient.clear();
});

it("sends no delayed intent once the session ends, while its page load is pending", async () => {
  vi.useFakeTimers();
  const { preview, commit, queryClient } = renderChangeHook();
  const fetch = vi.spyOn(globalThis, "fetch");
  preview({ layout: { tabMaxWidth: 248 } });
  leaveSession(queryClient, "/sign-in");
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  await commit();
  expect(fetch).not.toHaveBeenCalled();
  expect(startPageLoad).toHaveBeenCalledExactlyOnceWith("/sign-in");
  expect(getAppearanceSnapshot()).toMatchObject({ accountId: null, isChanging: false });
  expect(getAppearanceSnapshot().preferences.layout.tabMaxWidth).toBe(
    DEFAULT_APPEARANCE.layout.tabMaxWidth,
  );
  queryClient.clear();
});

it("flushes the latest input committed while a save is awaiting acknowledgement", async () => {
  const { preview, commit, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const acknowledged = {
    ...account,
    preferences: {
      ...account.preferences,
      tokens: {
        ...account.preferences.tokens,
        colors: { ...account.preferences.tokens.colors, primary: "#ce2854" },
      },
    },
  };
  const final = {
    ...acknowledged,
    preferences: {
      ...acknowledged.preferences,
      layout: { ...acknowledged.preferences.layout, tabMaxWidth: 248 },
    },
  };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json({ json: final }));
  preview({ tokens: { colors: { primary: "#ce2854" } } });
  const saving = commit();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  preview({ layout: { tabMaxWidth: 248 } });
  const closing = commit();
  expect(getAppearanceSnapshot().preferences.layout.tabMaxWidth).toBe(248);
  expect(fetch).toHaveBeenCalledOnce();
  pending.resolve(Response.json({ json: acknowledged }));
  await Promise.all([saving, closing]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getCachedAccount(queryClient)).toStrictEqual(final);
  expect(getAppearanceSnapshot().preferences).toStrictEqual(final.preferences);
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  queryClient.clear();
});

it("keeps a continuous acknowledgement and drops unsaved input after display completion fails", async () => {
  vi.useFakeTimers();
  const { preview, commit, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const acknowledged = {
    ...account,
    preferences: {
      ...account.preferences,
      layout: { ...account.preferences.layout, tabMaxWidth: 248 },
      tokens: {
        ...account.preferences.tokens,
        colors: { ...account.preferences.tokens.colors, primary: "#ce2854" },
      },
    },
  };
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  preview({ tokens: { colors: { primary: "#ce2854" } } });
  const saving = commit();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  preview({ tokens: { colors: { primary: "#108846" } } });
  // A real store subscriber can fail during local completion after the RPC ACK.
  const stop = appearanceStore.subscribe(() => {
    stop();
    throw new Error("The confirmed display failed");
  });
  pending.resolve(Response.json({ json: acknowledged }));
  await saving;
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  await commit();
  expect(fetch).toHaveBeenCalledOnce();
  expect(getCachedAccount(queryClient)).toStrictEqual(acknowledged);
  expect(getAppearanceSnapshot().preferences).toStrictEqual(acknowledged.preferences);
  expect(getAppearanceSnapshot().failure?.kind).toBe("completion");
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  queryClient.clear();
});

it("discards newer intent after an uncertain continuous save and blocks resubmission", async () => {
  const { preview, commit, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  preview({ tokens: { colors: { primary: "#ce2854" } } });
  const saving = commit();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  preview({ tokens: { colors: { primary: "#108846" } } });
  pending.resolve(new Response("Lost acknowledgement", { status: 502 }));
  await saving;
  await commit();
  preview({ tokens: { colors: { primary: "#7d40c8" } } });
  expect(fetch).toHaveBeenCalledOnce();
  expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed");
  expect(getAppearanceSnapshot().preferences).toStrictEqual(account.preferences);
  queryClient.clear();
});

it("restores the last acknowledgement after a later continuous write is explicitly rejected", async () => {
  const { preview, commit, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const acknowledged = {
    ...account,
    preferences: {
      ...account.preferences,
      tokens: {
        ...account.preferences.tokens,
        colors: { ...account.preferences.tokens.colors, primary: "#ce2854" },
      },
    },
  };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(
      Response.json(
        {
          json: {
            defined: true,
            code: "FORBIDDEN",
            message: TENON_ERRORS.FORBIDDEN.message,
            data: { tenon: { ...TENON_ERRORS.FORBIDDEN } },
          },
        },
        { status: 403 },
      ),
    );
  preview({ tokens: { colors: { primary: "#ce2854" } } });
  const saving = commit();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  preview({ tokens: { colors: { primary: "#108846" } } });
  const committing = commit();
  pending.resolve(Response.json({ json: acknowledged }));
  await Promise.all([saving, committing]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getCachedAccount(queryClient)).toStrictEqual(acknowledged);
  expect(getAppearanceSnapshot().preferences).toStrictEqual(acknowledged.preferences);
  expect(getAppearanceSnapshot().failure?.kind).toBe("rejected");
  queryClient.clear();
});

it("previews immediately, blocks duplicate clicks and retains acknowledgement after a failed visual transition", async () => {
  const { update, account, queryClient } = renderChangeHook();
  vi.stubGlobal("window", {
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal("document", {
    documentElement: {
      dataset: {},
      classList: { toggle: () => {} },
      style: { colorScheme: "", setProperty: () => {}, removeProperty: () => {} },
    },
    startViewTransition: (update: () => void) => {
      update();
      return {
        ready: Promise.resolve(),
        finished: Promise.resolve(),
        updateCallbackDone: Promise.reject(new Error("A snapshot update failed")),
        skipTransition: () => {},
      };
    },
  });
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const first = update({ themeMode: "dark" }, { kind: "expand" });
  await update({ themeMode: "light" }, { kind: "immediate" });
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const saved = { ...account, preferences: { ...account.preferences, themeMode: "dark" } };
  pending.resolve(Response.json({ json: saved }));
  await first;
  expect(getCachedAccount(queryClient)).toStrictEqual(saved);
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  expect(getAppearanceSnapshot().failure?.kind).toBe("completion");
  await update({ themeMode: "light" }, { kind: "immediate" });
  expect(fetch).toHaveBeenCalledOnce();
  queryClient.clear();
});

it("rolls back explicit rejection to the latest confirmed account, permits retry and keeps cancellation quiet", async () => {
  const { update, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  const changing = update({ themeMode: "dark" }, { kind: "immediate" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  // A serialized language save may refresh the account while this operation is pending.
  const confirmed = {
    ...account,
    locale: "zh-CN" as const,
    preferences: {
      ...account.preferences,
      tokens: {
        ...account.preferences.tokens,
        colors: { ...account.preferences.tokens.colors, primary: "#ce2854" },
      },
    },
  };
  setCachedAccount(queryClient, confirmed);
  pending.resolve(
    Response.json(
      {
        json: {
          defined: true,
          code: "FORBIDDEN",
          message: TENON_ERRORS.FORBIDDEN.message,
          data: { tenon: { ...TENON_ERRORS.FORBIDDEN, requestId: "appearance-rejection" } },
        },
      },
      { status: 403 },
    ),
  );
  await changing;
  expect(getAppearanceSnapshot().preferences).toStrictEqual(confirmed.preferences);
  expect(getAppearanceSnapshot().failure?.kind).toBe("rejected");
  fetch.mockRejectedValueOnce(new DOMException("Cancelled", "AbortError"));
  await update({ themeMode: "dark" }, { kind: "immediate" });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getAppearanceSnapshot().failure).toBeUndefined();
  expect(getAppearanceSnapshot().preferences).toStrictEqual(confirmed.preferences);
  queryClient.clear();
});

it("locks an unconfirmed response until reload", async () => {
  const { update, queryClient, account } = renderChangeHook();
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("Proxy lost the response", { status: 502 }));
  await update({ themeMode: "dark" }, { kind: "immediate" });
  expect(getAppearanceSnapshot().preferences).toStrictEqual(account.preferences);
  expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed");
  await update({ themeMode: "dark" }, { kind: "immediate" });
  expect(fetch).toHaveBeenCalledOnce();
  queryClient.clear();
});

it("keeps guest changes entirely in the browser", async () => {
  const { update, queryClient, invalidate } = renderChangeHook(true);
  const fetch = vi.spyOn(globalThis, "fetch");
  await update({ themeMode: "dark" }, { kind: "immediate" });
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  expect(fetch).not.toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
  queryClient.clear();
});

it("applies no acknowledgement that arrives after the session ended", async () => {
  const { update, queryClient, account } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const changing = update({ themeMode: "dark" }, { kind: "immediate" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  leaveSession(queryClient, "/sign-in");
  pending.resolve(
    Response.json({
      json: {
        ...account,
        preferences: {
          ...account.preferences,
          themeMode: "dark",
          tokens: {
            ...account.preferences.tokens,
            colors: { ...account.preferences.tokens.colors, primary: "#ce2854" },
          },
        },
      },
    }),
  );
  expect(await changing).toBe(false);
  expect(getAppearanceSnapshot()).toMatchObject({
    accountId: null,
    isChanging: false,
    failure: undefined,
  });
  expect(getAppearanceSnapshot().preferences.tokens.colors.primary).toBe(
    account.preferences.tokens.colors.primary,
  );
  expect(startPageLoad).toHaveBeenCalledExactlyOnceWith("/sign-in");
  queryClient.clear();
});

it("does not let a fast save replace the old page before the transition takes its snapshot", async () => {
  const { update, queryClient, account } = renderChangeHook();
  const updated = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  const start = vi.fn<
    (
      update: () => void,
    ) => Pick<ViewTransition, "ready" | "finished" | "updateCallbackDone" | "skipTransition">
  >(() => ({
    updateCallbackDone: updated.promise,
    ready: ready.promise,
    finished: finished.promise,
    skipTransition: () => {},
  }));
  vi.stubGlobal("window", {
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal("document", {
    documentElement: {
      dataset: {},
      classList: { toggle: () => {} },
      style: { colorScheme: "", setProperty: () => {}, removeProperty: () => {} },
    },
    startViewTransition: start,
  });
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: { ...account, preferences: { ...account.preferences, themeMode: "dark" } },
    }),
  );
  const changing = update({ themeMode: "dark" }, { kind: "expand" });
  await vi.waitFor(() => expect(getCachedAccount(queryClient)?.preferences.themeMode).toBe("dark"));
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("system");
  const transitionUpdate = start.mock.calls[0]?.[0];
  if (!transitionUpdate) {
    throw new Error("Expected a transition update");
  }
  transitionUpdate();
  updated.resolve();
  ready.resolve();
  finished.resolve();
  await changing;
  expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  queryClient.clear();
});
