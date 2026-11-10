import { QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { getCachedAccount, leaveSession, meQueryOptions, setCachedAccount } from "./me.api.ts";
import { useUpdatePreferences } from "./update-preferences.api.ts";
import { useUpdateProfile } from "./update-profile.api.ts";

// Node tests cannot navigate; observe the session end's page load at its helper.
const { startPageLoad } = vi.hoisted(() => ({ startPageLoad: vi.fn<(href: string) => void>() }));
vi.mock("#/lib/utils/page-load.util.ts", () => ({ startPageLoad }));

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "profile@example.test",
  name: "Before",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
afterEach(() => {
  startPageLoad.mockReset();
  vi.restoreAllMocks();
});

it("queues a profile write behind a preference write and keeps both ACKs over an older account read", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const capture =
    vi.fn<
      (value: {
        profile: ReturnType<typeof useUpdateProfile>;
        preferences: ReturnType<typeof useUpdatePreferences>;
      }) => void
    >();
  function Probe() {
    capture({ profile: useUpdateProfile(), preferences: useUpdatePreferences() });
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const hooks = capture.mock.calls[0]?.[0];
  if (!hooks) {
    throw new Error("Expected real mutation hooks");
  }
  const oldRead = Promise.withResolvers<Response>();
  const preference = Promise.withResolvers<Response>();
  const dark = { ...ACCOUNT, preferences: { ...ACCOUNT.preferences, themeMode: "dark" as const } };
  // The profile commits after the preference, so its complete ACK carries both changes.
  const renamed = { ...dark, name: "Confirmed name" };
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/rpc/account/me") {
      return oldRead.promise;
    }
    if (url === "/api/rpc/account/updatePreferences") {
      return preference.promise;
    }
    if (url === "/api/rpc/account/updateProfile") {
      return Response.json({ json: renamed });
    }
    throw new Error("Unexpected native request");
  });
  const urls = () => request.mock.calls.map(([url]) => url);
  const reading = cache.query({ ...meQueryOptions, staleTime: 0 });
  await vi.waitFor(() => expect(urls()).toStrictEqual(["/api/rpc/account/me"]));
  const changingPreference = hooks.preferences.mutateAsync({ themeMode: "dark" });
  await vi.waitFor(() => expect(urls()).toContain("/api/rpc/account/updatePreferences"));
  const renaming = hooks.profile.mutateAsync({ name: "Confirmed name" }, crypto.randomUUID());
  await vi.waitFor(() =>
    expect(
      cache
        .getMutationCache()
        .getAll()
        .filter((mutation) => mutation.state.isPaused),
    ).toHaveLength(1),
  );
  expect(urls()).not.toContain("/api/rpc/account/updateProfile");
  preference.resolve(Response.json({ json: dark }));
  await changingPreference;
  await renaming;
  expect(getCachedAccount(cache)).toStrictEqual(renamed);
  oldRead.resolve(Response.json({ json: ACCOUNT }));
  await reading;
  expect(getCachedAccount(cache)).toStrictEqual(renamed);
  expect(urls()).toStrictEqual([
    "/api/rpc/account/me",
    "/api/rpc/account/updatePreferences",
    "/api/rpc/account/updateProfile",
  ]);
  cache.clear();
});

it("sends a profile write's authentication failure to global session recovery", async () => {
  const onAuthError = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
  const cache = createQueryClient({ onAuthError });
  setCachedAccount(cache, ACCOUNT);
  const capture = vi.fn<(value: ReturnType<typeof useUpdateProfile>) => void>();
  function Probe() {
    capture(useUpdateProfile());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const profile = capture.mock.calls[0]?.[0];
  if (!profile) {
    throw new Error("Expected profile hook");
  }
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(
      {
        json: {
          defined: true,
          code: "UNAUTHORIZED",
          message: "Authentication required.",
          data: { tenon: { ...TENON_ERRORS.UNAUTHORIZED } },
        },
      },
      { status: 401 },
    ),
  );
  await expect(
    profile.mutateAsync({ name: "Rejected" }, crypto.randomUUID()),
  ).rejects.toMatchObject({
    code: TENON_ERRORS.UNAUTHORIZED.code,
  });
  expect(onAuthError).toHaveBeenCalledExactlyOnceWith(TENON_ERRORS.UNAUTHORIZED.code, undefined);
  expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  expect(request).toHaveBeenCalledOnce();
  cache.clear();
});

it("keeps the account removed when a self-write ACK arrives after the session ends", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const capture = vi.fn<(value: ReturnType<typeof useUpdateProfile>) => void>();
  function Probe() {
    capture(useUpdateProfile());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const profile = capture.mock.calls[0]?.[0];
  if (!profile) {
    throw new Error("Expected profile hook");
  }
  const acknowledgement = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/rpc/account/updateProfile") {
      return acknowledgement.promise;
    }
    // The page is unloading; a list refresh after the ACK has nothing to show.
    return Response.json({ json: { items: [], total: 0 } });
  });
  const renaming = profile.mutateAsync({ name: "Late name" }, crypto.randomUUID());
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  leaveSession(cache, "/sign-in");
  expect(startPageLoad).toHaveBeenCalledExactlyOnceWith("/sign-in");
  acknowledgement.resolve(Response.json({ json: { ...ACCOUNT, name: "Late name" } }));
  await expect(renaming).resolves.toMatchObject({ name: "Late name" });
  expect(getCachedAccount(cache)).toBeUndefined();
  expect(cache.getQueryCache().find({ queryKey: meQueryOptions.queryKey })).toBeUndefined();
  cache.clear();
});
