// @vitest-environment jsdom
import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { defineTableConfig } from "#/routes/_app/-factories/table-config.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { useTableSearch } from "./use-table-search.ts";
import type { TableSearchController } from "./use-table-search.ts";

const CONFIG = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, search: true, keyword: true, sort: true } },
  defaultSort: "name",
});
type Input = z.output<typeof CONFIG.cursorInput>;
type Page = z.output<typeof CONFIG.cursorOutput>;
type Key = readonly ["cursor-records", Input];
// Only the transport is faked; each read answers with an empty page and no further anchors.
const request = vi.fn<(input: Input) => Promise<Page>>();
const BINDING = defineTableConfig(CONFIG, {
  pagination: "cursor",
  queryOptions: (
    input,
  ): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } => {
    const normalized = CONFIG.cursorInput.parse(input);
    return {
      queryKey: ["cursor-records", normalized],
      queryFn: () => request(normalized),
      placeholderData: keepPreviousData,
      staleTime: 1_000,
    };
  },
});
let root: Root | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  request.mockReset();
  request.mockImplementation(async (input) => ({
    items: [],
    pagination: {
      pageSize: input.pageSize,
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  cache?.clear();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("uses a fixed cursor caller, preserves the child/foreign/history slice and resets only owned positions", async () => {
  let current: TableSearchController<typeof BINDING> | undefined;
  function RecordsPage() {
    const controller = useTableSearch(BINDING);
    expectTypeOf(controller.input).toEqualTypeOf<z.output<typeof CONFIG.cursorInput>>();
    expectTypeOf(controller.pagination).toEqualTypeOf<"cursor">();
    useEffect(() => {
      current = controller;
    }, [controller]);
    return <Outlet />;
  }
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const page = createRoute({
    getParentRoute: () => rootRoute,
    path: "records",
    validateSearch: BINDING.searchSchema,
    component: RecordsPage,
  });
  const child = createRoute({
    getParentRoute: () => page,
    path: "child",
    component: () => <p>Child</p>,
  });
  const history = createMemoryHistory({
    initialEntries: ["/records/child?after=anchor&tenant=one#section"],
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([page.addChildren([child])]),
    history,
  });
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await router.load();
    root?.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(() => expect(current).toBeDefined());
  if (!current) {
    throw new Error("Expected a mounted cursor caller");
  }
  expect(current.input).toMatchObject({ pagination: "cursor", after: "anchor", pageSize: 20 });
  expect(current.input).not.toHaveProperty("page");
  await act(async () => {
    await current?.setSearch({ before: "previous" });
  });
  expect(current.search).toStrictEqual({ before: "previous" });
  expect(router.state.location.pathname).toBe("/records/child");
  expect(router.state.location.hash).toBe("section");
  expect(router.state.location.search).toMatchObject({ tenant: "one", before: "previous" });
  await act(async () => {
    await current?.setSearch({ q: "Ada" });
  });
  expect(current.search).toStrictEqual({ q: "Ada" });
  await act(async () => {
    await current?.setSearch({ after: "next" });
  });
  await act(async () => {
    await current?.setFilterValues({ name: "Alice" });
  });
  expect(current.search).toStrictEqual({ q: "Ada", name: "Alice" });
  expect(current.input).toMatchObject({
    pagination: "cursor",
    q: "Ada",
    filter: { combinator: "and", rules: [{ field: "name", operator: "contains", value: "Alice" }] },
  });
  expect(current.input).not.toHaveProperty("after");
  expect(current.input).not.toHaveProperty("before");
  // A fresh cursor page names no position, so the controller never rewrites the URL from it.
  const href = router.state.location.href;
  await vi.waitFor(() => expect(current?.query.isFetchedAfterMount).toBe(true));
  expect(current.query.isFetching).toBe(false);
  expect(router.state.location.href).toBe(href);
});
