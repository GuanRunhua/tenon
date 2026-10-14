import { QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import {
  getCachedAccount,
  refreshCurrentAccount,
  removeCachedAccount,
  setCachedAccount,
} from "./me.api.ts";
import { useUpdatePreferences } from "./update-preferences.api.ts";
import { useUpdateProfile } from "./update-profile.api.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "profile@example.test",
  name: "Before",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  appearance: appearanceSchema.parse({}),
  permissions: [],
};
afterEach(() => vi.restoreAllMocks());

it("preserves confirmed names through older preference ACKs and older account reads while newer grants/preferences survive", async () => {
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
  const oldPreference = Promise.withResolvers<Response>();
  const renamed = { ...ACCOUNT, name: "Confirmed name" };
  const dark = { ...ACCOUNT, appearance: { ...ACCOUNT.appearance, themeMode: "dark" as const } };
  let reads = 0;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/rpc/account/me") {
      reads++;
      return reads === 1
        ? oldRead.promise
        : Response.json({
            json: {
              ...renamed,
              appearance: dark.appearance,
              permissions: ["user.read"],
              locale: "zh-CN",
            },
          });
    }
    if (url === "/api/rpc/account/updatePreferences") {
      return oldPreference.promise;
    }
    if (url === "/api/rpc/account/updateProfile") {
      return Response.json({ json: renamed });
    }
    throw new Error("Unexpected native request");
  });
  const polling = refreshCurrentAccount(cache);
  await vi.waitFor(() => expect(reads).toBe(1));
  const changingPreference = hooks.preferences.mutateAsync({ themeMode: "dark" });
  await vi.waitFor(() =>
    expect(request.mock.calls.some(([url]) => url === "/api/rpc/account/updatePreferences")).toBe(
      true,
    ),
  );
  await hooks.profile.mutateAsync({ name: "Confirmed name" });
  expect(getCachedAccount(cache)?.name).toBe("Confirmed name");
  oldPreference.resolve(Response.json({ json: dark }));
  await changingPreference;
  expect(getCachedAccount(cache)).toMatchObject({
    name: "Confirmed name",
    appearance: { themeMode: "dark" },
  });
  oldRead.resolve(Response.json({ json: ACCOUNT }));
  await polling;
  expect(getCachedAccount(cache)).toStrictEqual({
    ...renamed,
    appearance: dark.appearance,
    permissions: ["user.read"],
    locale: "zh-CN",
  });
  expect(
    request.mock.calls.filter(([url]) => url === "/api/rpc/account/updateProfile"),
  ).toHaveLength(1);
  cache.clear();
});

it("refreshes a Users self-rename after an older account read and protects the confirmed name from a late preference ACK", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const capture =
    vi.fn<
      (value: {
        user: ReturnType<typeof useUpdateUser>;
        preferences: ReturnType<typeof useUpdatePreferences>;
      }) => void
    >();
  function Probe() {
    capture({ user: useUpdateUser(), preferences: useUpdatePreferences() });
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const hooks = capture.mock.calls[0]?.[0];
  if (!hooks) {
    throw new Error("Expected self-rename hooks");
  }
  const oldRead = Promise.withResolvers<Response>();
  const preference = Promise.withResolvers<Response>();
  let reads = 0;
  const renamed = { ...ACCOUNT, name: "Renamed from Users", permissions: ["user.read"] };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/rpc/account/me") {
      return ++reads === 1 ? oldRead.promise : Response.json({ json: renamed });
    }
    if (url === "/api/rpc/account/updatePreferences") {
      return preference.promise;
    }
    if (url === "/api/rpc/user/update") {
      return Response.json({ json: { userId: ACCOUNT.id } });
    }
    throw new Error("Unexpected self-rename request");
  });
  const polling = refreshCurrentAccount(cache);
  await vi.waitFor(() => expect(reads).toBe(1));
  const changingPreference = hooks.preferences.mutateAsync({ themeMode: "dark" });
  await hooks.user.mutateAsync({ userId: ACCOUNT.id, name: "Renamed from Users" });
  oldRead.resolve(Response.json({ json: ACCOUNT }));
  await polling;
  expect(getCachedAccount(cache)?.name).toBe("Renamed from Users");
  preference.resolve(
    Response.json({
      json: { ...ACCOUNT, appearance: { ...ACCOUNT.appearance, themeMode: "dark" } },
    }),
  );
  await changingPreference;
  expect(getCachedAccount(cache)).toMatchObject({
    name: "Renamed from Users",
    permissions: ["user.read"],
    appearance: { themeMode: "dark" },
  });
  cache.clear();
});

it("cancels a previous profile write's 401 after same-user relogin before global recovery", async () => {
  const onAuthError = vi.fn<() => void>();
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
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const writing = profile.mutateAsync({ name: "Old request" }).catch((error: unknown) => error);
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  removeCachedAccount(cache);
  setCachedAccount(cache, { ...ACCOUNT, name: "New login" });
  pending.resolve(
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
  expect(await writing).toMatchObject({ reason: "cancelled" });
  expect(getCachedAccount(cache)?.name).toBe("New login");
  expect(onAuthError).not.toHaveBeenCalled();
  cache.clear();
});
