import { InfiniteQueryObserver } from "@tanstack/react-query";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { ListSecurityActivityOutput, SecurityActivity } from "@tenon/contracts";

import {
  clearSecurityActivityCache,
  getSecurityActivityQueryOptions,
  refreshSecurityActivity,
} from "./get-security-activity.api.ts";
import { removeCachedAccount } from "./me.api.ts";

function page(start: number, hasNextPage = true): ListSecurityActivityOutput {
  return {
    items: Array.from({ length: 20 }, (_, index) => ({
      id: `019a17e4-3c4b-7000-8000-${String(start + index).padStart(12, "0")}`,
      occurredAt: "2026-10-14T00:00:00Z",
      action: "user.signIn",
      outcome: "success",
      errorCode: null,
      ipAddress: null,
      userAgent: null,
      administratorName: null,
      revokedSessionCount: null,
      affectedUserAgent: null,
      passkeyName: null,
    })),
    pagination: {
      pageSize: 20,
      hasNextPage,
      hasPreviousPage: start > 0,
      startCursor: `start-${start}`,
      endCursor: `next-${start + 20}`,
    },
  };
}
afterEach(() => vi.restoreAllMocks());
it("retains inferred page/cursor/signal types and one generated infinite key", () => {
  const options = getSecurityActivityQueryOptions();
  expectTypeOf(options.queryFn).returns.resolves.toEqualTypeOf<ListSecurityActivityOutput>();
  expectTypeOf(options.queryFn).parameter(0).toHaveProperty("signal").toEqualTypeOf<AbortSignal>();
  expectTypeOf(options.initialPageParam).toEqualTypeOf<string | undefined>();
});
it("appends pages and retains 40 on failed native first-page refresh, then replaces with 20", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: page(0) }))
    .mockResolvedValueOnce(Response.json({ json: page(20) }));
  const observer = new InfiniteQueryObserver(cache, getSecurityActivityQueryOptions());
  const unsubscribe = observer.subscribe(() => {});
  await vi.waitFor(() => expect(observer.getCurrentResult().data?.pages).toHaveLength(1));
  await observer.fetchNextPage();
  expect(observer.getCurrentResult().data?.pages.flatMap((value) => value.items)).toHaveLength(40);
  fetch.mockRejectedValueOnce(new TypeError("offline"));
  await expect(refreshSecurityActivity(cache)).rejects.toBeDefined();
  expect(observer.getCurrentResult().data?.pages.flatMap((value) => value.items)).toHaveLength(40);
  expect(observer.getCurrentResult().isRefetchError).toBe(true);
  fetch.mockResolvedValueOnce(Response.json({ json: page(100) }));
  await refreshSecurityActivity(cache);
  expect(observer.getCurrentResult().data?.pages).toStrictEqual([page(100)]);
  expect(cache.getQueryCache().getAll()).toHaveLength(1);
  unsubscribe();
  cache.clear();
});
it.each(["success", "unauthorized"] as const)(
  "cancels an old-session %s result and retires private pages on authentication removal",
  async (result) => {
    const onAuthError = vi.fn<() => void>();
    const cache = createQueryClient({ onAuthError });
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const observer = new InfiniteQueryObserver(cache, getSecurityActivityQueryOptions());
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const signal = fetch.mock.calls[0]?.[1]?.signal;
    removeCachedAccount(cache);
    expect(signal?.aborted).toBe(true);
    pending.resolve(
      result === "success"
        ? Response.json({ json: page(0) })
        : Response.json({ json: { code: "UNAUTHORIZED" } }, { status: 401 }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cache.getQueryData(getSecurityActivityQueryOptions().queryKey)).toBeUndefined();
    expect(onAuthError).not.toHaveBeenCalled();
    unsubscribe();
    cache.clear();
  },
);
it("evicts inactive pages and keeps public queries available", () => {
  const cache = createQueryClient({ onAuthError() {} });
  cache.setQueryData(getSecurityActivityQueryOptions().queryKey, {
    pages: [page(0)],
    pageParams: [undefined],
  });
  cache.setQueryData(["public-health"], true);
  clearSecurityActivityCache(cache);
  expect(cache.getQueryData(getSecurityActivityQueryOptions().queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public-health"])).toBe(true);
  expectTypeOf<SecurityActivity>().not.toBeAny();
  cache.clear();
});
