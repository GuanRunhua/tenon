import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { clearSessionState } from "#/lib/apis/account/me.api.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { userSearchConfig } from "@tenon/contracts";

import { getUserListQueryOptions, useGetUserList } from "./get-user-list.api.ts";
const FIRST_INPUT = { page: 1, pageSize: 20, sort: "-createdAt" } as const;
const FIRST_PAGE: z.output<typeof userSearchConfig.offsetOutput> = {
  items: [
    {
      id: "019a17e4-3c4b-7000-8000-000000000001",
      name: "Ada",
      email: "ada@example.test",
      status: "active",
      isSuperAdmin: false,
      twoFactorEnabled: false,
      roles: [],
      lastSignInAt: null,
      createdAt: "2026-10-04T00:00:00Z",
      version: 0,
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
const CURSOR_PAGE: z.output<typeof userSearchConfig.cursorOutput> = {
  items: FIRST_PAGE.items,
  pagination: {
    pageSize: 20,
    hasNextPage: true,
    hasPreviousPage: false,
    startCursor: "start",
    endCursor: "end",
  },
};
afterEach(() => vi.restoreAllMocks());
it("supplies a callable query function with concrete public options and result types", () => {
  const options = getUserListQueryOptions({});
  type Page = z.output<typeof userSearchConfig.offsetOutput>;
  type Key = typeof options.queryKey;
  expectTypeOf(options).toExtend<
    UseQueryOptions<Page, TenonClientError, Page, Key> & { queryFn: QueryFunction<Page, Key> }
  >();
  expectTypeOf(options.queryFn).returns.resolves.toEqualTypeOf<Page>();
  expectTypeOf(options.queryFn).parameter(0).toHaveProperty("signal").toEqualTypeOf<AbortSignal>();
  expectTypeOf(options.queryFn).parameter(0).toHaveProperty("client").toEqualTypeOf<QueryClient>();
  const useOffsetList = (input: z.input<typeof userSearchConfig.offsetInput>) =>
    useGetUserList(input);
  const useCursorList = (input: z.input<typeof userSearchConfig.cursorInput>) =>
    useGetUserList(input);
  expectTypeOf(useOffsetList).returns.toEqualTypeOf<UseQueryResult<Page, TenonClientError>>();
  expectTypeOf(useCursorList).returns.toEqualTypeOf<
    UseQueryResult<z.output<typeof userSearchConfig.cursorOutput>, TenonClientError>
  >();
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
    getUserListQueryOptions({ pagination: "offset", page: 1, pageSize: 20 }).queryKey,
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
  const cursorOptions = getUserListQueryOptions({ pagination: "cursor" });
  const anchoredOptions = getUserListQueryOptions({ pagination: "cursor", after: "position" });
  cache.setQueryData(cursorOptions.queryKey, CURSOR_PAGE);
  cache.setQueryData(anchoredOptions.queryKey, CURSOR_PAGE);
  cache.setQueryData(["public-health"], { healthy: true });
  clearSessionState(cache);
  expect(cache.getQueryData(getUserListQueryOptions(sourceInput).queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public-health"])).toStrictEqual({ healthy: true });
  expect(cache.getQueryData(cursorOptions.queryKey)).toBeUndefined();
  expect(cache.getQueryData(anchoredOptions.queryKey)).toBeUndefined();
  expect(
    cache.getQueryData(getUserListQueryOptions({ ...FIRST_INPUT, page: 3 }).queryKey),
  ).toBeUndefined();
  cache.clear();
});

it("retains generated SDK keys and distinct cursor first/after/before addresses", () => {
  const cursor = getUserListQueryOptions({ pagination: "cursor" });
  const after = getUserListQueryOptions({ pagination: "cursor", after: "position" });
  const before = getUserListQueryOptions({ pagination: "cursor", before: "position" });
  expect(cursor.queryKey).toStrictEqual(
    orpcQuery.user.list.queryKey({ input: userSearchConfig.input.parse({ pagination: "cursor" }) }),
  );
  expect(cursor.queryKey).not.toStrictEqual(getUserListQueryOptions({}).queryKey);
  expect(after.queryKey).not.toStrictEqual(cursor.queryKey);
  expect(before.queryKey).not.toStrictEqual(after.queryKey);
  expectTypeOf(cursor.queryFn).returns.resolves.toEqualTypeOf<
    z.output<typeof userSearchConfig.cursorOutput>
  >();
  expectTypeOf(cursor.queryFn).returns.resolves.not.toBeAny();
  expectTypeOf(cursor.queryFn).parameter(0).toHaveProperty("signal").toEqualTypeOf<AbortSignal>();
  expectTypeOf(cursor.queryFn).parameter(0).toHaveProperty("client").toEqualTypeOf<QueryClient>();
});

const WRONG_MODE_CASES = ["offset", "cursor"] as const;
it("retains both response-mode mismatch directions", () => {
  expect(WRONG_MODE_CASES).toHaveLength(2);
});
it.each(WRONG_MODE_CASES)("rejects a wrong-mode response for a checked %s caller", async (mode) => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: mode === "cursor" ? FIRST_PAGE : CURSOR_PAGE }));
  const options = getUserListQueryOptions(
    mode === "cursor" ? { pagination: "cursor" } : { pagination: "offset" },
  );
  await expect(cache.query(options)).rejects.toMatchObject({ name: "ZodError" });
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  expect(fetch).toHaveBeenCalledOnce();
  cache.clear();
});
it("validates field conditions before a native query can construct a broader address", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  expect(() =>
    getUserListQueryOptions({
      filter: {
        combinator: "and",
        rules: [{ field: "status", operator: "in", value: ["unsupported"] }],
      },
    }),
  ).toThrow("Invalid option");
  expect(fetch).not.toHaveBeenCalled();
});

const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
const OTHER_ROLE_ID = "019a17e4-3c4b-7000-8000-000000000011";
const ROLE_REQUEST_MODES = ["offset", "cursor"] as const;
it("covers both role-scoped pagination modes", () => {
  expect(ROLE_REQUEST_MODES).toHaveLength(2);
});
it.each(ROLE_REQUEST_MODES)(
  "retains the UUID member scope in %s wire input and normalized private cache keys",
  async (pagination) => {
    const input = { pagination, roleId: ROLE_ID };
    const options = getUserListQueryOptions(input);
    expect(userSearchConfig.input.parse(input)).toHaveProperty("roleId", ROLE_ID);
    expect(options.queryKey).toStrictEqual(
      orpcQuery.user.list.queryKey({ input: userSearchConfig.input.parse(input) }),
    );
    expect(options.queryKey).not.toStrictEqual(getUserListQueryOptions({ pagination }).queryKey);
    expect(options.queryKey).not.toStrictEqual(
      getUserListQueryOptions({ pagination, roleId: OTHER_ROLE_ID }).queryKey,
    );
    expect(options.queryKey).toStrictEqual(
      getUserListQueryOptions(
        pagination === "offset"
          ? { pagination, roleId: ROLE_ID, page: 1, pageSize: 20 }
          : { pagination, roleId: ROLE_ID, pageSize: 20 },
      ).queryKey,
    );
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        Response.json({ json: pagination === "cursor" ? CURSOR_PAGE : FIRST_PAGE }),
      );
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await cache.query(options);
    const body = fetch.mock.calls[0]?.[1]?.body;
    if (typeof body !== "string") {
      throw new Error("Expected the native SDK serialized request body");
    }
    expect(JSON.parse(body)).toStrictEqual({ json: userSearchConfig.input.parse(input) });
    expect(JSON.parse(body).json.roleId).toBe(ROLE_ID);
    expect(cache.getQueryData(getUserListQueryOptions({ pagination }).queryKey)).toBeUndefined();
    expect(
      cache.getQueryData(getUserListQueryOptions({ pagination, roleId: OTHER_ROLE_ID }).queryKey),
    ).toBeUndefined();
    cache.clear();
  },
);
it("rejects invalid member UUIDs before creating or fetching a query address", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  expect(() => getUserListQueryOptions({ roleId: "invalid-role" })).toThrow(/UUID/);
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps scoped cursor first, next and previous addresses distinct", () => {
  const cursor = getUserListQueryOptions({ pagination: "cursor", roleId: ROLE_ID });
  const after = getUserListQueryOptions({ pagination: "cursor", roleId: ROLE_ID, after: "anchor" });
  const before = getUserListQueryOptions({
    pagination: "cursor",
    roleId: ROLE_ID,
    before: "anchor",
  });
  expect(cursor.queryKey).not.toStrictEqual(after.queryKey);
  expect(after.queryKey).not.toStrictEqual(before.queryKey);
});
