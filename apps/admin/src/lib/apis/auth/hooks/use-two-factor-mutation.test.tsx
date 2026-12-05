import { QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { getAccountSessionsQueryOptions } from "#/lib/apis/account/get-sessions.api.ts";
import { getTwoFactorStatusQueryOptions } from "#/lib/apis/account/get-two-factor-status.api.ts";
import {
  getCachedAccount,
  leaveSession,
  meQueryOptions,
  clearSessionState,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { useDisableTwoFactor } from "#/lib/apis/auth/disable-two-factor.api.ts";
import { useEnableTwoFactor } from "#/lib/apis/auth/enable-two-factor.api.ts";
import { useRegenerateBackupCodes } from "#/lib/apis/auth/regenerate-backup-codes.api.ts";
import { useRevealAuthenticatorSetup } from "#/lib/apis/auth/reveal-authenticator-setup.api.ts";
import { useSendTwoFactorEmail } from "#/lib/apis/auth/send-two-factor-email.api.ts";
import { useSignIn } from "#/lib/apis/auth/sign-in.api.ts";
import { useVerifyTwoFactorBackupCode } from "#/lib/apis/auth/verify-two-factor-backup-code.api.ts";
import { useVerifyTwoFactorEmail } from "#/lib/apis/auth/verify-two-factor-email.api.ts";
import { useVerifyTwoFactorTotp } from "#/lib/apis/auth/verify-two-factor-totp.api.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

vi.mock("#/lib/utils/page-load.util.ts", () => ({
  startPageLoad: vi.fn<(href: string) => void>(),
}));
const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en" as const,
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const URI = "otpauth://totp/Tenon:member@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Tenon";
const CODES = Array.from({ length: 10 }, (_, index) => `Code${index}-Mixed`);
const caches: QueryClient[] = [];
afterEach(() => {
  for (const cache of caches.splice(0)) {
    cache.clear();
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function createCache() {
  const cache = createQueryClient({ onAuthError() {} });
  caches.push(cache);
  return cache;
}
function renderHook<Hook>(cache: QueryClient, useHook: () => Hook) {
  const capture = vi.fn<(hook: Hook) => void>();
  function Probe() {
    capture(useHook());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const hook = capture.mock.calls[0]?.[0];
  if (!hook) {
    throw new Error("Expected hook");
  }
  return hook;
}
function getPath(url: RequestInfo | URL) {
  return url instanceof Request
    ? new URL(url.url).pathname
    : String(url).replace(/^https?:\/\/[^/]+/, "");
}
function mutationState(cache: QueryClient) {
  return JSON.stringify(
    cache
      .getMutationCache()
      .getAll()
      .map((mutation) => ({ state: mutation.state, options: mutation.options })),
  );
}

it("retains the account/cache during a native password challenge and clears them only after verified sign-in", async () => {
  const cache = createCache();
  setCachedAccount(cache, ACCOUNT);
  cache.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
    twoFactorEnabled: true,
    hasAuthenticator: true,
    backupCodesRemaining: 10,
  });
  const onSuccess = vi.fn<() => Promise<void>>().mockResolvedValue();
  const signIn = renderHook(cache, () => useSignIn({ onSuccess }));
  const verify = renderHook(cache, () => useVerifyTwoFactorTotp("sign-in", { onSuccess }));
  const native = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(native.promise);
  const password = signIn.mutateAsync({ email: ACCOUNT.email, password: "secret-password" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(mutationState(cache)).not.toMatch(/secret-password|returned-secret-token/);
  native.resolve(Response.json({ twoFactorRedirect: true, twoFactorMethods: ["totp", "otp"] }));
  await expect(password).resolves.toStrictEqual({ twoFactorMethods: ["totp", "otp"] });
  expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  expect(onSuccess).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(
    Response.json({ token: "returned-secret-token", user: { id: ACCOUNT.id } }),
  );
  await verify.mutateAsync("012345");
  expect(getCachedAccount(cache)).toBeUndefined();
  expect(cache.getQueryData(getTwoFactorStatusQueryOptions().queryKey)).toBeUndefined();
  expect(onSuccess).toHaveBeenCalledOnce();
  expect(readJsonBody(fetch.mock.calls[1]?.[1]?.body)).toStrictEqual({ code: "012345" });
  expect(mutationState(cache)).not.toMatch(/secret-password|012345|returned-secret-token/);
});

it("keeps every native secret outside pending and settled Query state and preserves native case/zeros", async () => {
  const cache = createCache();
  const enable = renderHook(cache, useEnableTwoFactor);
  const setup = renderHook(cache, useRevealAuthenticatorSetup);
  const regenerate = renderHook(cache, useRegenerateBackupCodes);
  const send = renderHook(cache, useSendTwoFactorEmail);
  const verifyTotp = renderHook(cache, () => useVerifyTwoFactorTotp("account"));
  const verifyEmail = renderHook(cache, () => useVerifyTwoFactorEmail("account"));
  const verifyBackup = renderHook(cache, () => useVerifyTwoFactorBackupCode("account"));
  const disable = renderHook(cache, useDisableTwoFactor);
  const native = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(native.promise);
  const first = enable.mutateAsync("secret-password");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(mutationState(cache)).not.toMatch(/secret-password|JBSWY3|Code0|012345|AbCdE/);
  native.resolve(Response.json({ method: "totp", totpURI: URI, backupCodes: CODES }));
  await expect(first).resolves.toStrictEqual({ totpURI: URI, backupCodes: CODES });
  fetch.mockResolvedValueOnce(Response.json({ totpURI: URI }));
  await expect(setup.mutateAsync("secret-password")).resolves.toStrictEqual({ totpURI: URI });
  fetch.mockResolvedValueOnce(Response.json({ backupCodes: CODES, status: true }));
  await expect(regenerate.mutateAsync("secret-password")).resolves.toStrictEqual({
    backupCodes: CODES,
  });
  fetch.mockResolvedValueOnce(Response.json({ status: true }));
  await send.mutateAsync();
  for (const [verify, code] of [
    [verifyTotp, "012345"],
    [verifyEmail, "000001"],
    [verifyBackup, "AbCdE-FgHiJ"],
  ] as const) {
    fetch.mockResolvedValueOnce(
      Response.json({ token: "returned-secret-token", user: { id: ACCOUNT.id } }),
    );
    await verify.mutateAsync(code);
    const request = fetch.mock.calls.at(-1);
    expect(readJsonBody(request?.[1]?.body)).toStrictEqual({ code });
  }
  fetch.mockResolvedValueOnce(Response.json({ status: true }));
  await disable.mutateAsync("secret-password");
  expect(readJsonBody(fetch.mock.calls[0]?.[1]?.body)).toStrictEqual({
    password: "secret-password",
    method: "totp",
  });
  expect(mutationState(cache)).not.toMatch(
    /secret-password|JBSWY3|Code0|012345|AbCdE|returned-secret-token/,
  );
  expect(fetch).toHaveBeenCalledTimes(8);
});

it("invalidates protected status and resets old-cookie device reads after account verification and disable", async () => {
  const cache = createCache();
  setCachedAccount(cache, ACCOUNT);
  const status = getTwoFactorStatusQueryOptions();
  const devices = getAccountSessionsQueryOptions();
  cache.setQueryData(devices.queryKey, {
    items: [
      {
        id: "old-device",
        userAgent: null,
        ipAddress: null,
        createdAt: "2026-10-15T00:00:00Z",
        lastActiveAt: "2026-10-15T00:00:00Z",
        isCurrent: true,
      },
    ],
  });
  cache.setQueryData(status.queryKey, {
    twoFactorEnabled: false,
    hasAuthenticator: false,
    backupCodesRemaining: 0,
  });
  let statusReads = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (getPath(url).startsWith("/api/auth/two-factor/")) {
      return Response.json({ token: "rotated", user: { id: ACCOUNT.id }, status: true });
    }
    if (getPath(url) === "/api/rpc/account/getTwoFactorStatus") {
      statusReads++;
      return Response.json({
        json: { twoFactorEnabled: true, hasAuthenticator: true, backupCodesRemaining: 10 },
      });
    }
    throw new Error("Unexpected request");
  });
  const unsubscribe = new QueryObserver(cache, { ...status, staleTime: Infinity }).subscribe(
    () => {},
  );
  const verify = renderHook(cache, () => useVerifyTwoFactorTotp("account"));
  await verify.mutateAsync("012345");
  await vi.waitFor(() => expect(statusReads).toBe(1));
  expect(cache.getQueryData(devices.queryKey)).toBeUndefined();
  expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  expect(cache.getQueryState(meQueryOptions.queryKey)?.isInvalidated).toBe(true);
  unsubscribe();
});

it("clears the protected status on both account removal and session end", () => {
  const cache = createCache();
  for (const end of [() => clearSessionState(cache), () => leaveSession(cache, "/sign-in")]) {
    cache.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
      twoFactorEnabled: true,
      hasAuthenticator: true,
      backupCodesRemaining: 9,
    });
    end();
    expect(cache.getQueryData(getTwoFactorStatusQueryOptions().queryKey)).toBeUndefined();
  }
});

it("does not retry a native rejection or malformed secret ACK", async () => {
  const cache = createCache();
  const enable = renderHook(cache, useEnableTwoFactor);
  const fetch = vi.spyOn(globalThis, "fetch");
  fetch.mockResolvedValueOnce(
    Response.json({ code: "INVALID_PASSWORD", message: "private" }, { status: 400 }),
  );
  await expect(enable.mutateAsync("secret-password")).rejects.toMatchObject({
    code: "INVALID_PASSWORD",
  });
  fetch.mockResolvedValueOnce(
    Response.json({ method: "totp", totpURI: "bad-secret", backupCodes: CODES }),
  );
  await expect(enable.mutateAsync("secret-password")).rejects.toMatchObject({
    kind: "communication",
    reason: "malformed",
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(mutationState(cache)).not.toMatch(/bad-secret|Code0|secret-password/);
});

it("keeps password-only sign-in unchanged while stripping its native token/user result", async () => {
  const cache = createCache();
  setCachedAccount(cache, ACCOUNT);
  const onSuccess = vi.fn<() => Promise<void>>().mockResolvedValue();
  const signIn = renderHook(cache, () => useSignIn({ onSuccess }));
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    Response.json({ token: "secret-native-token", user: { id: ACCOUNT.id } }),
  );
  await expect(
    signIn.mutateAsync({ email: ACCOUNT.email, password: "secret-password" }),
  ).resolves.toBeNull();
  expect(onSuccess).toHaveBeenCalledOnce();
  expect(getCachedAccount(cache)).toBeUndefined();
  expect(mutationState(cache)).not.toMatch(/secret-native-token|secret-password/);
});

// Native Auth sends JSON text; assert the transport representation before inspecting it.
function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}
