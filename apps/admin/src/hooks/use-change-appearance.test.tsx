import { createMemoryHistory, RouterContextProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import {
  getCachedAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import {
  APPEARANCE_COMMIT_DELAY,
  DEFAULT_APPEARANCE,
} from "#/lib/constants/appearance.constants.ts";
import {
  applyAccountAppearance,
  getAppearanceSnapshot,
} from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { getRouter } from "#/router.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";

import { useChangeAppearance } from "./use-change-appearance.ts";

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
    appearance: DEFAULT_APPEARANCE,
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
      style: { colorScheme: "", setProperty: () => {}, removeProperty: () => {}, fontSize: "" },
    },
  });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const queryClient = router.options.context.queryClient;
  if (!isGuest) {
    setCachedAccount(queryClient, account);
  }
  applyAccountAppearance(isGuest ? null : account);
  const capture = vi.fn<(hook: ReturnType<typeof useChangeAppearance>) => void>();
  function ChangeProbe() {
    capture(useChangeAppearance());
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const APPEARANCE_SAVE_PATHS = ["immediate", "continuous"] as const;

it.each(APPEARANCE_SAVE_PATHS)(
  "saves %s layout preferences without rerunning the active page or layout",
  async (path) => {
    expect(APPEARANCE_SAVE_PATHS).toHaveLength(2);
    const {
      changeAppearance,
      previewChange,
      commitPreview,
      account,
      queryClient,
      invalidate,
      router,
    } = renderChangeHook();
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
        appearance: {
          ...account.appearance,
          layout: {
            ...account.appearance.layout,
            ...(path === "immediate" ? { breadcrumb: false } : { tabMaxWidth: 248 }),
          },
        },
      };
      const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: saved }));
      if (path === "immediate") {
        await changeAppearance({ layout: { breadcrumb: false } }, { kind: "immediate" });
      } else {
        previewChange({ layout: { tabMaxWidth: 248 } });
        await commitPreview();
      }
      expect(fetch).toHaveBeenCalledOnce();
      expect(getCachedAccount(queryClient)).toStrictEqual(saved);
      expect(getAppearanceSnapshot().appearance).toStrictEqual(saved.appearance);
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
  const { previewChange, commitPreview, account, queryClient } = renderChangeHook();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: { ...account, appearance: { ...account.appearance, brandColor: "#108846" } },
    }),
  );
  previewChange({ brandColor: "#ce2854" });
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY - 100);
  previewChange({ brandColor: "#108846" });
  expect(getAppearanceSnapshot().appearance.brandColor).toBe("#108846");
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY - 1);
  expect(fetch).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await commitPreview();
  await commitPreview();
  expect(fetch).toHaveBeenCalledOnce();
  expect(getCachedAccount(queryClient)?.appearance.brandColor).toBe("#108846");
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  queryClient.clear();
});

it("keeps a newer preview through a late acknowledgement and saves only the latest intent", async () => {
  const { previewChange, commitPreview, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  previewChange({ brandColor: "#ce2854" });
  const first = commitPreview();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  previewChange({ brandColor: "#7d40c8" });
  previewChange({ brandColor: "#108846", layout: { tabMaxWidth: 248 } });
  const closing = commitPreview();
  const observed: string[] = [];
  const { subscribeAppearance } = await import("#/lib/instances/appearance.instance.ts");
  const unsubscribe = subscribeAppearance(() =>
    observed.push(getAppearanceSnapshot().appearance.brandColor),
  );
  const final = {
    ...account,
    locale: "zh-CN" as const,
    appearance: {
      ...account.appearance,
      brandColor: "#108846",
      layout: { ...account.appearance.layout, tabMaxWidth: 248 },
    },
  };
  fetch.mockResolvedValueOnce(Response.json({ json: final }));
  pending.resolve(
    Response.json({
      json: { ...account, appearance: { ...account.appearance, brandColor: "#ce2854" } },
    }),
  );
  await Promise.all([first, closing]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(observed).not.toContain("#ce2854");
  expect(getCachedAccount(queryClient)).toStrictEqual(final);
  expect(getAppearanceSnapshot().appearance).toStrictEqual(final.appearance);
  unsubscribe();
  queryClient.clear();
});

it("drops delayed intents on a same-account new login", async () => {
  vi.useFakeTimers();
  const { previewChange, commitPreview, account, queryClient } = renderChangeHook();
  const fetch = vi.spyOn(globalThis, "fetch");
  previewChange({ layout: { tabMaxWidth: 248 } });
  removeCachedAccount(queryClient);
  setCachedAccount(queryClient, account);
  applyAccountAppearance(account);
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  await commitPreview();
  expect(fetch).not.toHaveBeenCalled();
  expect(getAppearanceSnapshot().appearance).toStrictEqual(account.appearance);
  queryClient.clear();
});

it("flushes the latest input committed while a save is awaiting acknowledgement", async () => {
  const { previewChange, commitPreview, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const acknowledged = { ...account, appearance: { ...account.appearance, brandColor: "#ce2854" } };
  const final = {
    ...acknowledged,
    appearance: {
      ...acknowledged.appearance,
      layout: { ...acknowledged.appearance.layout, tabMaxWidth: 248 },
    },
  };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json({ json: final }));
  previewChange({ brandColor: "#ce2854" });
  const saving = commitPreview();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  previewChange({ layout: { tabMaxWidth: 248 } });
  const closing = commitPreview();
  expect(getAppearanceSnapshot().appearance.layout.tabMaxWidth).toBe(248);
  expect(fetch).toHaveBeenCalledOnce();
  pending.resolve(Response.json({ json: acknowledged }));
  await Promise.all([saving, closing]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getCachedAccount(queryClient)).toStrictEqual(final);
  expect(getAppearanceSnapshot().appearance).toStrictEqual(final.appearance);
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  queryClient.clear();
});

it("keeps a continuous acknowledgement and drops unsaved input after display completion fails", async () => {
  vi.useFakeTimers();
  const { previewChange, commitPreview, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const acknowledged = {
    ...account,
    appearance: {
      ...account.appearance,
      brandColor: "#ce2854",
      layout: { ...account.appearance.layout, tabMaxWidth: 248 },
    },
  };
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  previewChange({ brandColor: "#ce2854" });
  const saving = commitPreview();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  previewChange({ brandColor: "#108846" });
  vi.spyOn(document.documentElement.classList, "toggle").mockImplementationOnce(() => {
    throw new Error("The confirmed display failed");
  });
  pending.resolve(Response.json({ json: acknowledged }));
  await saving;
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  await commitPreview();
  expect(fetch).toHaveBeenCalledOnce();
  expect(getCachedAccount(queryClient)).toStrictEqual(acknowledged);
  expect(getAppearanceSnapshot().appearance).toStrictEqual(acknowledged.appearance);
  expect(getAppearanceSnapshot().failure?.kind).toBe("completion");
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  queryClient.clear();
});

it("discards newer intent after an uncertain continuous save and blocks resubmission", async () => {
  const { previewChange, commitPreview, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  previewChange({ brandColor: "#ce2854" });
  const saving = commitPreview();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  previewChange({ brandColor: "#108846" });
  pending.resolve(new Response("Lost acknowledgement", { status: 502 }));
  await saving;
  await commitPreview();
  previewChange({ brandColor: "#7d40c8" });
  expect(fetch).toHaveBeenCalledOnce();
  expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed");
  expect(getAppearanceSnapshot().appearance).toStrictEqual(account.appearance);
  queryClient.clear();
});

it("restores the last acknowledgement after a later continuous write is explicitly rejected", async () => {
  const { previewChange, commitPreview, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const acknowledged = { ...account, appearance: { ...account.appearance, brandColor: "#ce2854" } };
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
  previewChange({ brandColor: "#ce2854" });
  const saving = commitPreview();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  previewChange({ brandColor: "#108846" });
  const committing = commitPreview();
  pending.resolve(Response.json({ json: acknowledged }));
  await Promise.all([saving, committing]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getCachedAccount(queryClient)).toStrictEqual(acknowledged);
  expect(getAppearanceSnapshot().appearance).toStrictEqual(acknowledged.appearance);
  expect(getAppearanceSnapshot().failure?.kind).toBe("rejected");
  queryClient.clear();
});

it("previews immediately, blocks duplicate clicks and retains acknowledgement after a failed visual transition", async () => {
  const { changeAppearance, account, queryClient } = renderChangeHook();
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
  const first = changeAppearance({ themeMode: "dark" }, { kind: "expand" });
  await changeAppearance({ themeMode: "light" }, { kind: "immediate" });
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const saved = { ...account, appearance: { ...account.appearance, themeMode: "dark" } };
  pending.resolve(Response.json({ json: saved }));
  await first;
  expect(getCachedAccount(queryClient)).toStrictEqual(saved);
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  expect(getAppearanceSnapshot().failure?.kind).toBe("completion");
  await changeAppearance({ themeMode: "light" }, { kind: "immediate" });
  expect(fetch).toHaveBeenCalledOnce();
  queryClient.clear();
});

it("rolls back explicit rejection to the latest confirmed account, permits retry and keeps cancellation quiet", async () => {
  const { changeAppearance, account, queryClient } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pending.promise);
  const changing = changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  // A serialized language save may refresh the account while this operation is pending.
  const confirmed = {
    ...account,
    locale: "zh-CN" as const,
    appearance: { ...account.appearance, brandColor: "#ce2854" },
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
  expect(getAppearanceSnapshot().appearance).toStrictEqual(confirmed.appearance);
  expect(getAppearanceSnapshot().failure?.kind).toBe("rejected");
  fetch.mockRejectedValueOnce(new DOMException("Cancelled", "AbortError"));
  await changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getAppearanceSnapshot().failure).toBeUndefined();
  expect(getAppearanceSnapshot().appearance).toStrictEqual(confirmed.appearance);
  queryClient.clear();
});

it("locks an unconfirmed response until reload and discards a previous account's late response", async () => {
  const { changeAppearance, queryClient, account } = renderChangeHook();
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("Proxy lost the response", { status: 502 }));
  await changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  expect(getAppearanceSnapshot().appearance).toStrictEqual(account.appearance);
  expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed");
  await changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  expect(fetch).toHaveBeenCalledOnce();
  const next = { ...account, id: crypto.randomUUID() };
  removeCachedAccount(queryClient);
  setCachedAccount(queryClient, next);
  applyAccountAppearance(next);
  const pending = Promise.withResolvers<Response>();
  fetch.mockReturnValueOnce(pending.promise);
  const changing = changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  removeCachedAccount(queryClient);
  setCachedAccount(queryClient, account);
  applyAccountAppearance(account);
  pending.resolve(
    Response.json({ json: { ...next, appearance: { ...next.appearance, themeMode: "dark" } } }),
  );
  await changing;
  expect(getCachedAccount(queryClient)).toStrictEqual(account);
  expect(getAppearanceSnapshot().appearance).toStrictEqual(account.appearance);
  expect(getAppearanceSnapshot().failure).toBeUndefined();
  queryClient.clear();
});

it("keeps guest changes entirely in the browser", async () => {
  const { changeAppearance, queryClient, invalidate } = renderChangeHook(true);
  const fetch = vi.spyOn(globalThis, "fetch");
  await changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  expect(fetch).not.toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
  queryClient.clear();
});

it("reapplies a same-account login after removal without keeping the old pending preview", async () => {
  const { changeAppearance, queryClient, account } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const changing = changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  removeCachedAccount(queryClient);
  setCachedAccount(queryClient, account);
  applyAccountAppearance(account);
  pending.resolve(
    Response.json({
      json: { ...account, appearance: { ...account.appearance, themeMode: "dark" } },
    }),
  );
  await changing;
  expect(getAppearanceSnapshot().appearance).toStrictEqual(account.appearance);
  expect(getCachedAccount(queryClient)).toStrictEqual(account);
  expect(getAppearanceSnapshot().isChanging).toBe(false);
  queryClient.clear();
});

it("does not let a fast save replace the old page before the transition takes its snapshot", async () => {
  const { changeAppearance, queryClient, account } = renderChangeHook();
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
      json: { ...account, appearance: { ...account.appearance, themeMode: "dark" } },
    }),
  );
  const changing = changeAppearance({ themeMode: "dark" }, { kind: "expand" });
  await vi.waitFor(() => expect(getCachedAccount(queryClient)?.appearance.themeMode).toBe("dark"));
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("system");
  const update = start.mock.calls[0]?.[0];
  if (!update) {
    throw new Error("Expected a transition update");
  }
  update();
  updated.resolve();
  ready.resolve();
  finished.resolve();
  await changing;
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  queryClient.clear();
});
