import { QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { getAccountSessionsQueryOptions, resetAccountSessions } from "./get-sessions.api.ts";
import { getCachedAccount, removeCachedAccount, setCachedAccount } from "./me.api.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  permissions: [],
  preferences: preferencesSchema.parse({}),
};
const SESSION = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  ipAddress: null,
  userAgent: null,
  createdAt: "2026-10-14T00:00:00Z",
  lastActiveAt: "2026-10-14T00:00:00Z",
  isCurrent: true,
};
afterEach(() => vi.restoreAllMocks());

it("caches only validated safe session fields using the generated native query", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { items: [{ ...SESSION, token: "private" }] } }));
  const options = getAccountSessionsQueryOptions();
  expect(await cache.query(options)).toStrictEqual({ items: [SESSION] });
  expect(request.mock.calls[0]?.[0]).toBe("/api/rpc/account/listSessions");
  expect(cache.getQueryData(options.queryKey)).toStrictEqual({ items: [SESSION] });
  cache.clear();
});

it("retires private device data through authentication removal including same-user login", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  setCachedAccount(cache, ACCOUNT);
  const options = getAccountSessionsQueryOptions();
  cache.setQueryData(options.queryKey, { items: [SESSION] });
  cache.setQueryData(["public-health"], { healthy: true });
  removeCachedAccount(cache);
  setCachedAccount(cache, ACCOUNT);
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public-health"])).toStrictEqual({ healthy: true });
  cache.clear();
});

it.each(["success", "unauthorized"] as const)(
  "keeps the rotated device list when an old-cookie read's %s arrives after rotation",
  async (outcome) => {
    const onAuthError = vi.fn<() => void>();
    const cache = createQueryClient({ onAuthError });
    setCachedAccount(cache, ACCOUNT);
    const pending = Promise.withResolvers<Response>();
    const fresh = { items: [{ ...SESSION, id: "019a17e4-3c4b-7000-8000-000000000003" }] };
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(Response.json({ json: fresh }));
    const observer = new QueryObserver(cache, getAccountSessionsQueryOptions());
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    // What a password ACK does: reset cancels the old-cookie read and rereads for the observer from empty.
    await resetAccountSessions(cache);
    expect(cache.getQueryData(getAccountSessionsQueryOptions().queryKey)).toStrictEqual(fresh);
    pending.resolve(
      outcome === "success"
        ? Response.json({ json: { items: [SESSION] } })
        : Response.json(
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
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cache.getQueryData(getAccountSessionsQueryOptions().queryKey)).toStrictEqual(fresh);
    expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
    expect(onAuthError).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(2);
    unsubscribe();
    cache.clear();
  },
);
