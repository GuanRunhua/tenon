import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import type { z } from "zod";

import type { userSearchConfig } from "@tenon/contracts";

import { getUserListQueryOptions } from "./get-user-list.api.ts";

afterEach(() => vi.restoreAllMocks());
it("keeps default/explicit offset keys equal and cursor addresses separate with concrete checked result types", () => {
  const offset = getUserListQueryOptions({});
  const cursor = getUserListQueryOptions({ pagination: "cursor" });
  const roleId = "019a17e4-3c4b-7000-8000-000000000010";
  const scopedOffset = getUserListQueryOptions({ roleId });
  const scopedCursor = getUserListQueryOptions({ pagination: "cursor", roleId });
  expectTypeOf(scopedOffset.queryFn).returns.resolves.toEqualTypeOf<
    z.output<typeof userSearchConfig.offsetOutput>
  >();
  expectTypeOf(scopedCursor.queryFn).returns.resolves.toEqualTypeOf<
    z.output<typeof userSearchConfig.cursorOutput>
  >();
  expectTypeOf<z.input<typeof userSearchConfig.offsetInput>["roleId"]>().toEqualTypeOf<
    string | undefined
  >();
  expectTypeOf<z.input<typeof userSearchConfig.cursorInput>["roleId"]>().toEqualTypeOf<
    string | undefined
  >();
  expectTypeOf(offset.queryFn).returns.resolves.toEqualTypeOf<
    z.output<typeof userSearchConfig.offsetOutput>
  >();
  expectTypeOf(cursor.queryFn).returns.resolves.toEqualTypeOf<
    z.output<typeof userSearchConfig.cursorOutput>
  >();
  expect(offset.queryKey).toStrictEqual(
    getUserListQueryOptions({ pagination: "offset", page: 1, pageSize: 20 }).queryKey,
  );
  expect(cursor.queryKey).not.toStrictEqual(offset.queryKey);
  expect(
    getUserListQueryOptions({ pagination: "cursor", after: "anchor" }).queryKey,
  ).not.toStrictEqual(getUserListQueryOptions({ pagination: "cursor", before: "anchor" }).queryKey);
});
it("rejects a response in the other mode at the native SDK Query boundary", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: {
        items: [],
        pagination: {
          page: 1,
          pageSize: 20,
          total: 0,
          pageCount: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await expect(client.query(getUserListQueryOptions({ pagination: "cursor" }))).rejects.toThrow(
    /startCursor/,
  );
  client.clear();
});
