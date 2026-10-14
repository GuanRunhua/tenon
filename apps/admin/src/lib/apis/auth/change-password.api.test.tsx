import { QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { getAccountSessionsQueryOptions } from "#/lib/apis/account/get-sessions.api.ts";
import {
  getAccountCacheIdentity,
  getCachedAccount,
  refreshCurrentAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { useChangePassword } from "./change-password.api.ts";

const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en" as const,
  appearance: appearanceSchema.parse({}),
  permissions: [],
};
afterEach(() => vi.restoreAllMocks());

it("keeps current/new passwords and native tokens out of pending and settled MutationCache and retires old reads after rotation", async () => {
  const onAuthError = vi.fn<() => void>();
  const cache = createQueryClient({ onAuthError });
  setCachedAccount(cache, ACCOUNT);
  const identity = getAccountCacheIdentity(cache);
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
  const old = Promise.withResolvers<Response>();
  const native = Promise.withResolvers<Response>();
  let reads = 0;
  const freshSessions = {
    items: [
      {
        id: "019a17e4-3c4b-7000-8000-000000000003",
        userAgent: null,
        ipAddress: null,
        createdAt: "2026-10-14T00:00:00Z",
        lastActiveAt: "2026-10-14T00:00:00Z",
        isCurrent: true,
      },
    ],
  };
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = getRequestUrl(url);
    if (path.endsWith("/change-password")) {
      return native.promise;
    }
    if (path === "/api/rpc/account/me") {
      reads++;
      return reads === 1 ? old.promise : Response.json({ json: ACCOUNT });
    }
    if (path === "/api/rpc/account/listSessions") {
      return Response.json({ json: freshSessions });
    }
    throw new Error("Unexpected native request");
  });
  const oldRead = refreshCurrentAccount(cache).catch(() => {});
  await vi.waitFor(() => expect(reads).toBe(1));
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
  old.resolve(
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
  await oldRead;
  await vi.waitFor(() =>
    expect(cache.getQueryData(getAccountSessionsQueryOptions().queryKey)).toStrictEqual(
      freshSessions,
    ),
  );
  expect(getAccountCacheIdentity(cache)).toBe(identity);
  expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  expect(onAuthError).not.toHaveBeenCalled();
  expect(state()).not.toMatch(/old-secret-password|new-secret-password|returned-secret-token/);
  cache.clear();
});

it("maps wrong-current-password feedback through the actual native SDK without retrying", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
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
    throw new Error("Expected password hook");
  }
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
