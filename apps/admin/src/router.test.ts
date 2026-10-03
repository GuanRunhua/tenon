import { ORPCError } from "@orpc/client";
import { createMemoryHistory } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { getRouter } from "./router.tsx";

beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} }));
afterEach(() => vi.unstubAllGlobals());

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
      isPasswordSetupRequired: false,
      locale: "zh-CN",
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
      isPasswordSetupRequired: false,
      locale: "zh-CN",
    };
    router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), me);

    await router.load();

    const appMatch = router.state.matches.find((match) => match.routeId === "/_app");
    expect(appMatch?.context.me).toStrictEqual(me);
    expect(router.options.context.i18n.language).toBe("zh-CN");
    expect(router.state.matches[1]?.status).toBe("success");
    router.options.context.queryClient.clear();
  });

  it("treats an unauthorized account query as a signed-out session", async () => {
    const router = getRouter();
    router.update({
      context: router.options.context,
      history: createMemoryHistory({ initialEntries: ["/"] }),
      origin: "http://localhost",
      isServer: false,
      scrollRestoration: false,
    });
    vi.spyOn(router.options.context.queryClient, "query").mockRejectedValue(
      new ORPCError("UNAUTHORIZED"),
    );

    await router.load();

    const appMatch = router.state.matches.find((match) => match.routeId === "/_app");
    expect(appMatch?.context.me).toBeNull();
    expect(router.state.matches[1]?.status).toBe("success");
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
    const error = new ORPCError("INTERNAL_SERVER_ERROR");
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
      new ORPCError("UNAUTHORIZED"),
    );
    await router.load();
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
    isPasswordSetupRequired: false,
    locale: "en",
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
    new ORPCError("UNAUTHORIZED"),
  );
  await router.load();
  expect(router.state.matches.find((match) => match.routeId === "/_app")?.status).toBe("success");
  expect(router.options.context.i18n.language).toBe("en");
  router.options.context.queryClient.clear();
});
