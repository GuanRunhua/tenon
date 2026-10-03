import { ORPCError } from "@orpc/client";
import { createMemoryHistory } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { getRouter } from "./router.tsx";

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
    const me = {
      id: "019a17e4-3c4b-7000-8000-000000000001",
      email: "admin@example.com",
      name: "Admin",
      isPasswordSetupRequired: false,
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
    const me = {
      id: "019a17e4-3c4b-7000-8000-000000000001",
      email: "admin@example.com",
      name: "Admin",
      isPasswordSetupRequired: false,
    };
    router.options.context.queryClient.setQueryData(orpcQuery.account.me.queryKey(), me);

    await router.load();

    const appMatch = router.state.matches.find((match) => match.routeId === "/_app");
    expect(appMatch?.context.me).toStrictEqual(me);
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
    expect(router.state.matches[0]?.status).toBe("success");
    expect(router.state.matches[1]?.routeId).toBe("/_app");
    expect(router.state.matches[1]?.status).toBe("pending");
    router.options.context.queryClient.clear();
  });
});
