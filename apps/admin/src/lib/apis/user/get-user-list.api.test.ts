import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import type { userListDefinition } from "@tenon/contracts";

import { getUserListQueryOptions, useGetUserList } from "./get-user-list.api.ts";
const FIRST_INPUT = { page: 1, pageSize: 20, sort: "-createdAt" } as const;
const FIRST_PAGE: z.output<typeof userListDefinition.output> = {
  items: [
    {
      id: "019a17e4-3c4b-7000-8000-000000000001",
      name: "Ada",
      email: "ada@example.test",
      status: "active",
      isSuperAdmin: false,
      createdAt: "2026-10-04T00:00:00Z",
    },
  ],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
afterEach(() => vi.restoreAllMocks());
it("supplies a callable query function with concrete public options and result types", () => {
  const options = getUserListQueryOptions({});
  type Page = z.output<typeof userListDefinition.output>;
  type Key = typeof options.queryKey;
  expectTypeOf(options).toExtend<
    UseQueryOptions<Page, TenonClientError, Page, Key> & { queryFn: QueryFunction<Page, Key> }
  >();
  expectTypeOf(options.queryFn).returns.resolves.toEqualTypeOf<Page>();
  expectTypeOf(options.queryFn).parameter(0).toHaveProperty("signal").toEqualTypeOf<AbortSignal>();
  expectTypeOf(options.queryFn).parameter(0).toHaveProperty("client").toEqualTypeOf<QueryClient>();
  expectTypeOf(useGetUserList).returns.toEqualTypeOf<UseQueryResult<Page, TenonClientError>>();
});
it("does not lend another address's cached rows to a failed request", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: FIRST_PAGE }))
    .mockRejectedValueOnce(new TypeError("offline"));
  const observer = new QueryObserver(cache, getUserListQueryOptions(FIRST_INPUT));
  const unsubscribe = observer.subscribe(() => {});
  await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
  observer.setOptions(getUserListQueryOptions({ ...FIRST_INPUT, q: "other" }));
  await vi.waitFor(() => expect(observer.getCurrentResult().isError).toBe(true));
  const otherOptions = getUserListQueryOptions({ ...FIRST_INPUT, q: "late" });
  cache.setQueryData(
    otherOptions.queryKey,
    { ...FIRST_PAGE, items: [] },
    { updatedAt: Date.now() + 10000 },
  );
  expect(cache.getQueryData(getUserListQueryOptions(FIRST_INPUT).queryKey)).toStrictEqual(
    FIRST_PAGE,
  );
  expect(observer.getCurrentResult().data).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
  unsubscribe();
  cache.clear();
});
it("normalizes omitted and explicit pagination defaults before constructing keys", () => {
  expect(getUserListQueryOptions({}).queryKey).toStrictEqual(
    getUserListQueryOptions({ page: 1, pageSize: 20 }).queryKey,
  );
});
it("clears all user-list addresses at an authentication boundary while preserving public caches", () => {
  const cache = new QueryClient();
  const sourceInput = { ...FIRST_INPUT, page: 99 };
  const effective = {
    ...FIRST_PAGE,
    pagination: {
      ...FIRST_PAGE.pagination,
      page: 3,
      total: 45,
      pageCount: 3,
      hasPreviousPage: true,
    },
  };
  cache.setQueryData(getUserListQueryOptions(sourceInput).queryKey, effective);
  cache.setQueryData(getUserListQueryOptions({ ...FIRST_INPUT, page: 3 }).queryKey, effective);
  cache.setQueryData(["public-health"], { healthy: true });
  removeCachedAccount(cache);
  expect(cache.getQueryData(getUserListQueryOptions(sourceInput).queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public-health"])).toStrictEqual({ healthy: true });
  expect(
    cache.getQueryData(getUserListQueryOptions({ ...FIRST_INPUT, page: 3 }).queryKey),
  ).toBeUndefined();
  cache.clear();
});
