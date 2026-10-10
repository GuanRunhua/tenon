import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";

import { getRoleListQueryOptions } from "./get-role-list.api.ts";
const PAGE = {
  items: [],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 0,
    pageCount: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
afterEach(() => vi.restoreAllMocks());
it("normalizes offset defaults and validates the selected response mode", async () => {
  expect(getRoleListQueryOptions({}).queryKey).toStrictEqual(
    getRoleListQueryOptions({ pagination: "offset", page: 1, pageSize: 20 }).queryKey,
  );
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: PAGE }))
    .mockResolvedValueOnce(
      Response.json({
        json: {
          items: [],
          pagination: {
            pageSize: 20,
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            endCursor: null,
          },
        },
      }),
    );
  await expect(cache.fetchQuery(getRoleListQueryOptions({}))).resolves.toStrictEqual(PAGE);
  await expect(cache.fetchQuery(getRoleListQueryOptions({ q: "other" }))).rejects.toMatchObject({
    name: "ZodError",
  });
  cache.clear();
});
it("retires every private role address while keeping public data", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const options = getRoleListQueryOptions({ page: 99 });
  const result = cache.fetchQuery(options).catch((error: unknown) => error);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  cache.setQueryData(getRoleListQueryOptions({ q: "saved" }).queryKey, PAGE);
  cache.setQueryData(["public"], true);
  removeCachedAccount(cache);
  pending.resolve(Response.json({ json: PAGE }));
  await result;
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  expect(cache.getQueryData(getRoleListQueryOptions({ q: "saved" }).queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public"])).toBe(true);
  cache.clear();
});
