import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, QueryFunctionContext, UseQueryOptions } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useEffect } from "react";
import { expect, expectTypeOf, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

// The useTableSearch tests (URL, memory and page correction) share this list, route tree and reads.
export const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    priority: z.number(),
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    code: z.enum(["", "all", "kept"]),
    createdAt: z.string(),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    priority: { valueType: VALUE_TYPES.NUMBER, search: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    rank: { valueType: VALUE_TYPES.NUMBER, search: true },
    code: { valueType: VALUE_TYPES.ENUM, search: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true },
  },
  defaultSort: "title",
  defaultPageSize: 50,
});
type Input = z.output<typeof DEFINITION.offsetInput>;
export type Page = z.output<typeof DEFINITION.offsetOutput>;
type Key = readonly ["records", Input];
// Only the transport is faked; normalization, keys, seeding and cancellation stay real.
export const request = vi.fn<(input: Input, context: QueryFunctionContext<Key>) => Promise<Page>>();
// A module-shaped factory owns normalization and canonical cache keys.
export function getRecordListQueryOptions(
  input: z.input<typeof DEFINITION.offsetInput>,
): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } {
  const normalized = DEFINITION.offsetInput.parse(input);
  return {
    queryKey: ["records", normalized],
    queryFn: (context) => request(normalized, context),
    placeholderData: keepPreviousData,
    staleTime: 1_000,
  };
}
export const BINDING = defineTableConfig(DEFINITION, { queryOptions: getRecordListQueryOptions });
export const SCHEMA = BINDING.searchSchema;
export type Search = z.output<typeof SCHEMA>;
export type Controller = TableSearchController<typeof BINDING>;
export const FOREIGN = { tenant: "one", childTab: "activity", selection: ["a", "b"] };
export const START: Search = {
  page: 3,
  pageSize: 100,
  sort: "-priority",
  q: "Original",
  status: "ready",
  enabled: true,
  rank: 7,
  code: "kept",
};
const { page: _page, ...resetPage } = START;
// START without its page: an owned search change returns to the first page.
export const RESET_PAGE = resetPage;
export const EFFECTIVE = {
  page: 2,
  pageSize: 50,
  total: 51,
  pageCount: 2,
  hasNextPage: false,
  hasPreviousPage: true,
};
export const FIRST_PAGE: Page = {
  items: [],
  pagination: {
    page: 1,
    pageSize: 50,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

let cache: ReturnType<typeof createQueryClient> | undefined;

// Call from `beforeEach`: each read answers at its own position, so only a test's chosen response
// corrects it.
export function resetRequests() {
  request.mockReset();
  request.mockImplementation(async (input) => ({
    items: [],
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total: input.page * input.pageSize,
      pageCount: input.page,
      hasNextPage: false,
      hasPreviousPage: input.page > 1,
    },
  }));
}

// Call from `afterEach`: the Query cache outlives the rendered tree.
export function cleanupTable() {
  cache?.clear();
  cache = undefined;
  vi.restoreAllMocks();
}

// Use Router's public serializer so booleans, numbers, empty strings and JSON fields follow real URLs.
export function href(search: Record<string, unknown>, path = "/teams/a/records/one") {
  return `${path}${defaultStringifySearch(search)}#details`;
}

// A parent-rendered list remains visible while its child blocks navigation; no production route seam is needed.
export async function renderTable({
  initialHref = href({ ...FOREIGN, ...START }),
  memory = false,
  second = false,
  strict = false,
} = {}) {
  const captured = new Map<string, Controller>();
  const blocked = Promise.withResolvers<void>();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  // Expose committed controller results through a test-only capture, not production injection props.
  function Probe({ name, syncToUrl }: { name: string; syncToUrl: boolean }) {
    const table = useTableSearch(BINDING, { syncToUrl });
    expectTypeOf(table.search.status).toEqualTypeOf<
      "queued" | "ready" | readonly ("queued" | "ready")[] | undefined
    >();
    expectTypeOf(table.search.enabled).toEqualTypeOf<boolean | undefined>();
    expectTypeOf(table.input).toEqualTypeOf<z.output<typeof DEFINITION.offsetInput>>();
    useEffect(() => {
      captured.set(name, table);
    }, [name, table]);
    return null;
  }
  // Separate mounted instances prove memory isolation while sharing the same nearest route.
  function Parent() {
    return (
      <>
        <Probe name="first" syncToUrl={!memory} />
        {second && <Probe name="second" syncToUrl={false} />}
        <Outlet />
      </>
    );
  }
  const rootRoute = createRootRoute();
  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "teams/$teamId/records",
    validateSearch: SCHEMA,
    component: Parent,
  });
  const childRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: "$recordId",
    validateSearch: z.object({ childTab: z.string().optional(), hold: z.boolean().optional() }),
    beforeLoad: ({ search }) => (search.hold ? blocked.promise : undefined),
  });
  const outsideRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "outside",
    validateSearch: z.object({ hold: z.boolean().optional() }),
    beforeLoad: ({ search }) => (search.hold ? blocked.promise : undefined),
  });
  const history = createMemoryHistory({ initialEntries: [initialHref] });
  history.replace(initialHref, { tabNavigationId: "preserved" });
  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute]), outsideRoute]),
    history,
    scrollRestoration: false,
  });
  const navigate = vi.spyOn(router, "navigate");
  await router.load();
  const content = (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await render(strict ? <StrictMode>{content}</StrictMode> : content);
  await expect.poll(() => captured.get("first")).toBeDefined();
  // A missing capture indicates a route or render failure instead of inventing a controller result.
  function table(name = "first") {
    const value = captured.get(name);
    if (!value) {
      throw new Error(`Expected the mounted ${name} table`);
    }
    return value;
  }
  return { router, history, table, navigate, blocked, queryClient };
}
