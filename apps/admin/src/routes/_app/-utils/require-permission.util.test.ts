import { createMemoryHistory } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getRouter } from "#/router.tsx";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonForbiddenException } from "@tenon/exceptions";

import { requirePermission } from "./require-permission.util.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("allows the declared grant and denies missing grants with a local forbidden error", () => {
  expect(() =>
    requirePermission({ ability: defineAbilityFor(["user.read"]) }, "user.read"),
  ).not.toThrow();
  const denied = () => requirePermission({ ability: defineAbilityFor([]) }, "user.read");
  expect(denied).toThrowError(TenonForbiddenException);
  expect(denied).toThrowError(expect.objectContaining({ code: TENON_ERRORS.FORBIDDEN.code }));
});

it("keeps a denied real /system/users route at its address before its page can issue a list request", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/system/users"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    name: "Reader",
    email: "reader@example.test",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    preferences: preferencesSchema.parse({}),
  });
  const fetch = vi.spyOn(globalThis, "fetch");
  await router.load();
  expect(router.state.location.pathname).toBe("/system/users");
  expect(router.state.matches.at(-1)).toMatchObject({
    status: "error",
    error: { code: TENON_ERRORS.FORBIDDEN.code },
  });
  expect(fetch).not.toHaveBeenCalled();
  router.options.context.queryClient.clear();
});

it("denies the real Users route to a literal user.create-only actor before any list consumer mounts", async () => {
  const ability = defineAbilityFor(["user.create"]);
  expect(ability.can("create", "user")).toBe(true);
  expect(ability.can("read", "user")).toBe(false);
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/system/users"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, {
    id: "019a17e4-3c4b-7000-8000-000000000002",
    name: "Create-only actor",
    email: "create-only@example.test",
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: ["user.create"],
    preferences: preferencesSchema.parse({}),
  });
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    await router.load();
    expect(router.state.location.pathname).toBe("/system/users");
    expect(router.state.matches.at(-1)).toMatchObject({
      status: "error",
      error: { code: TENON_ERRORS.FORBIDDEN.code },
      context: { me: { isSuperAdmin: false, permissions: ["user.create"] } },
    });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    router.options.context.queryClient.clear();
  }
});
