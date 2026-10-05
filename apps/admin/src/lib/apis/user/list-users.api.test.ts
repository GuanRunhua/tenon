import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { userListDefinition } from "@tenon/contracts";

import {
  cacheCorrectedUserListPage,
  getCachedUserList,
  getUserListQueryOptions,
} from "./list-users.api.ts";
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
it("keeps the last successful request available after another request fails, regardless of unrelated late cache updates", async () => {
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
  expect(getCachedUserList(cache, FIRST_INPUT)).toStrictEqual(FIRST_PAGE);
  expect(fetch).toHaveBeenCalledTimes(2);
  unsubscribe();
  cache.clear();
});
it("reuses a corrected response without fetching again and immediately fetches after explicit invalidation", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const corrected = {
    ...FIRST_PAGE,
    pagination: {
      ...FIRST_PAGE.pagination,
      page: 3,
      total: 45,
      pageCount: 3,
      hasPreviousPage: true,
    },
  };
  cache.setQueryData(getUserListQueryOptions({ ...FIRST_INPUT, page: 99 }).queryKey, corrected);
  cacheCorrectedUserListPage(cache, { ...FIRST_INPUT, page: 99 }, corrected);
  const canonical = { ...FIRST_INPUT, page: 3 };
  expect(getCachedUserList(cache, canonical)).toBe(corrected);
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: { ...corrected, items: [{ ...FIRST_PAGE.items[0], name: "Refreshed" }] },
    }),
  );
  const options = getUserListQueryOptions(canonical);
  const observer = new QueryObserver(cache, options);
  const unsubscribe = observer.subscribe(() => {});
  await Promise.resolve();
  expect(observer.getCurrentResult().data).toBe(corrected);
  expect(fetch).not.toHaveBeenCalled();
  await cache.invalidateQueries({ queryKey: options.queryKey });
  expect(fetch).toHaveBeenCalledOnce();
  expect(observer.getCurrentResult().data?.items[0]?.name).toBe("Refreshed");
  unsubscribe();
  cache.clear();
});
it("clears only user lists at an authentication boundary and prevents a retired response seeding a new session", () => {
  const cache = new QueryClient();
  const sourceInput = { ...FIRST_INPUT, page: 99 };
  const corrected = {
    ...FIRST_PAGE,
    pagination: {
      ...FIRST_PAGE.pagination,
      page: 3,
      total: 45,
      pageCount: 3,
      hasPreviousPage: true,
    },
  };
  cache.setQueryData(getUserListQueryOptions(sourceInput).queryKey, corrected);
  cache.setQueryData(["public-health"], { healthy: true });
  removeCachedAccount(cache);
  expect(getCachedUserList(cache, sourceInput)).toBeUndefined();
  expect(cache.getQueryData(["public-health"])).toStrictEqual({ healthy: true });
  expect(cacheCorrectedUserListPage(cache, sourceInput, corrected)).toBe(false);
  expect(getCachedUserList(cache, { ...FIRST_INPUT, page: 3 })).toBeUndefined();
  cache.clear();
});
