// @vitest-environment jsdom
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

import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { useTableSearch } from "./use-table-search.ts";
import type { TableSearchController } from "./use-table-search.ts";

const CONFIG = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, search: true, keyword: true, sort: true } },
  defaultSort: "name",
});
let root: Root | undefined;
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("uses a fixed cursor caller, preserves the child/foreign/history slice and resets only owned positions", async () => {
  let current: TableSearchController<typeof CONFIG, "cursor"> | undefined;
  function Page() {
    const controller = useTableSearch(CONFIG, { pagination: "cursor" });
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
    validateSearch: createListSearchSchema(CONFIG, { pagination: "cursor" }),
    component: Page,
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await router.load();
    root?.render(<RouterProvider router={router} />);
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
  const href = router.state.location.href;
  await act(async () =>
    current?.correctPagination(
      { page: 3, pageSize: 20, total: 50, pageCount: 3, hasNextPage: false, hasPreviousPage: true },
      current.input,
    ),
  );
  expect(router.state.location.href).toBe(href);
});
