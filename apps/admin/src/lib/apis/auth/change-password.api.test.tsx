import { QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { getAccountSessionsQueryOptions } from "#/lib/apis/account/get-sessions.api.ts";
import { getCachedAccount, meQueryOptions, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { useChangePassword } from "./change-password.api.ts";

// Node has no document navigation; a session end is observed as a requested page load.
const { startPageLoad } = vi.hoisted(() => ({ startPageLoad: vi.fn<(href: string) => void>() }));
vi.mock("#/lib/utils/page-load.util.ts", () => ({ startPageLoad }));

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
const DEVICE = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  userAgent: null,
  ipAddress: null,
  createdAt: "2026-10-14T00:00:00Z",
  lastActiveAt: "2026-10-14T00:00:00Z",
  isCurrent: true,
};
afterEach(() => {
  startPageLoad.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Rendering the real hook creates its native MutationObserver without a DOM runtime.
function renderPasswordHook(cache: QueryClient) {
  const capture = vi.fn<(value: ReturnType<typeof useChangePassword>) => void>();
  function Probe() {
    capture(useChangePassword());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const password = capture.mock.calls[0]?.[0];
  if (!password) {
    throw new Error("Expected native password hook");
  }
  return password;
}

function rejectUnauthorized() {
  return Response.json(
    {
      json: {
        defined: true,
        code: "UNAUTHORIZED",
        message: "Authentication required.",
        data: { tenon: { ...TENON_ERRORS.UNAUTHORIZED } },
      },
    },
    { status: 401 },
  );
}

it("keeps passwords and native tokens out of MutationCache, and old-cookie 401s after rotation keep the session and show the new current device", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  // The real router supplies session recovery, which verifies a 401 against native get-session.
  const router = getRouter();
  const cache = router.options.context.queryClient;
  setCachedAccount(cache, ACCOUNT);
  const password = renderPasswordHook(cache);
  const native = Promise.withResolvers<Response>();
  const oldAccountRead = Promise.withResolvers<Response>();
  const oldDeviceRead = Promise.withResolvers<Response>();
  let accountReads = 0;
  let deviceReads = 0;
  const rotated = { items: [{ ...DEVICE, id: "019a17e4-3c4b-7000-8000-000000000003" }] };
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = getRequestUrl(url);
    if (path.endsWith("/change-password")) {
      return native.promise;
    }
    if (path.endsWith("/get-session")) {
      return Response.json({ session: { id: "rotated-session" }, user: { id: ACCOUNT.id } });
    }
    if (path === "/api/rpc/account/me") {
      return ++accountReads === 1 ? oldAccountRead.promise : Response.json({ json: ACCOUNT });
    }
    if (path === "/api/rpc/account/listSessions") {
      return ++deviceReads === 1 ? oldDeviceRead.promise : Response.json({ json: rotated });
    }
    throw new Error("Unexpected native request");
  });
  const invalidate = vi.spyOn(cache, "invalidateQueries");
  // The Devices pane observes the list, and an account read sent before rotation is still in flight.
  const devices = new QueryObserver(cache, getAccountSessionsQueryOptions());
  const unsubscribe = devices.subscribe(() => {});
  const accountRead = cache.query({ ...meQueryOptions, staleTime: 0 }).catch(() => {});
  await vi.waitFor(() =>
    expect({ accountReads, deviceReads }).toStrictEqual({ accountReads: 1, deviceReads: 1 }),
  );
  const write = password.mutateAsync({
    currentPassword: "old-secret-password",
    newPassword: "new-secret-password",
  });
  await vi.waitFor(() =>
    expect(
      request.mock.calls.some(([url]) => getRequestUrl(url).endsWith("/change-password")),
    ).toBe(true),
  );
  const state = () =>
    JSON.stringify(
      cache
        .getMutationCache()
        .getAll()
        .map((mutation) => ({ state: mutation.state, options: mutation.options })),
    );
  expect(state()).not.toMatch(/old-secret-password|new-secret-password|returned-secret-token/);
  const body = request.mock.calls.find(([url]) =>
    getRequestUrl(url).endsWith("/change-password"),
  )?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  expect(JSON.parse(body)).toStrictEqual({
    currentPassword: "old-secret-password",
    newPassword: "new-secret-password",
    revokeOtherSessions: true,
  });
  native.resolve(Response.json({ token: "returned-secret-token", user: { id: ACCOUNT.id } }));
  await write;
  oldDeviceRead.resolve(rejectUnauthorized());
  oldAccountRead.resolve(rejectUnauthorized());
  await accountRead;
  await vi.waitFor(() =>
    expect(cache.getQueryData(getAccountSessionsQueryOptions().queryKey)).toStrictEqual(rotated),
  );
  // A live session marks the 401 as an older cookie's reply: recovery rereads instead of leaving.
  await vi.waitFor(() =>
    expect(invalidate).toHaveBeenCalledWith({ queryKey: meQueryOptions.queryKey, exact: true }),
  );
  expect(
    request.mock.calls.filter(([url]) => getRequestUrl(url).endsWith("/get-session")),
  ).toHaveLength(1);
  expect(request.mock.calls.some(([url]) => getRequestUrl(url).endsWith("/sign-out"))).toBe(false);
  expect(startPageLoad).not.toHaveBeenCalled();
  expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  expect(deviceReads).toBe(2);
  expect(state()).not.toMatch(/old-secret-password|new-secret-password|returned-secret-token/);
  unsubscribe();
  cache.clear();
});

// The list read before rotation: this device as current, plus another device rotation signs out.
const PRE_ROTATION = {
  items: [DEVICE, { ...DEVICE, id: "019a17e4-3c4b-7000-8000-000000000004", isCurrent: false }],
};

// The native password change and account reads succeed; device reads come from the test.
function mockRotation(readDevices: () => Response | Promise<Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = getRequestUrl(url);
    if (path.endsWith("/change-password")) {
      return Response.json({ token: "returned-secret-token", user: { id: ACCOUNT.id } });
    }
    if (path === "/api/rpc/account/me") {
      return Response.json({ json: ACCOUNT });
    }
    if (path === "/api/rpc/account/listSessions") {
      return readDevices();
    }
    throw new Error("Unexpected native request");
  });
}

it("rereads an observed device list from empty after rotation, never showing the pre-rotation list", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const password = renderPasswordHook(cache);
  const options = getAccountSessionsQueryOptions();
  const rotated = { items: [{ ...DEVICE, id: "019a17e4-3c4b-7000-8000-000000000003" }] };
  const reread = Promise.withResolvers<Response>();
  let deviceReads = 0;
  mockRotation(() =>
    ++deviceReads === 1 ? Response.json({ json: PRE_ROTATION }) : reread.promise,
  );
  // The Devices pane shows the list read before rotation.
  const unsubscribe = new QueryObserver(cache, options).subscribe(() => {});
  await vi.waitFor(() => expect(cache.getQueryData(options.queryKey)).toStrictEqual(PRE_ROTATION));
  await password.mutateAsync({
    currentPassword: "old-secret-password",
    newPassword: "new-secret-password",
  });
  await vi.waitFor(() => expect(deviceReads).toBe(2));
  // The old current device and the signed-out device's Sign out button are gone while it rereads.
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  reread.resolve(Response.json({ json: rotated }));
  await vi.waitFor(() => expect(cache.getQueryData(options.queryKey)).toStrictEqual(rotated));
  unsubscribe();
  cache.clear();
});

it("drops an unobserved pre-rotation device list after rotation without reading it", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const password = renderPasswordHook(cache);
  const options = getAccountSessionsQueryOptions();
  const readDevices = vi.fn<() => Response>(() => Response.json({ json: PRE_ROTATION }));
  mockRotation(readDevices);
  cache.setQueryData(options.queryKey, PRE_ROTATION);
  await password.mutateAsync({
    currentPassword: "old-secret-password",
    newPassword: "new-secret-password",
  });
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  expect(readDevices).not.toHaveBeenCalled();
  cache.clear();
});

it("maps wrong-current-password feedback through the actual native SDK without retrying", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const password = renderPasswordHook(cache);
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      Response.json({ code: "INVALID_PASSWORD", message: "Private native text" }, { status: 400 }),
    );
  await expect(
    password.mutateAsync({ currentPassword: "old-password", newPassword: "new-password" }),
  ).rejects.toMatchObject({ code: "INVALID_PASSWORD", codeNumber: 12005 });
  expect(request).toHaveBeenCalledOnce();
  cache.clear();
});

function getRequestUrl(url: RequestInfo | URL) {
  if (typeof url === "string") {
    return url;
  }
  if (url instanceof Request) {
    return url.url;
  }
  return url.href;
}
