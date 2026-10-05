import { RouterContextProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import {
  getCachedAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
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
    isPasswordSetupRequired: false,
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
      classList: { toggle: () => {} },
      style: { colorScheme: "", setProperty: () => {} },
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
  return { ...hook, queryClient, account, invalidate };
}

afterEach(() => {
  applyAccountAppearance(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("previews immediately, blocks duplicate clicks and retains acknowledgement after a failed layout refresh", async () => {
  const { changeAppearance, account, queryClient, invalidate } = renderChangeHook();
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const first = changeAppearance({ themeMode: "dark" }, { kind: "immediate" });
  await changeAppearance({ themeMode: "light" }, { kind: "immediate" });
  expect(getAppearanceSnapshot().appearance.themeMode).toBe("dark");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const saved = { ...account, appearance: { ...account.appearance, themeMode: "dark" } };
  invalidate.mockRejectedValue(new Error("A route chunk failed"));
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
