// @vitest-environment jsdom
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
import { act, StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { getAuditLogListQueryOptions } from "#/lib/apis/audit-log/get-audit-log-list.api.ts";
import { getUserListQueryOptions, useGetUserList } from "#/lib/apis/user/get-user-list.api.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import {
  auditLogSearchConfig,
  createSearchConfig,
  userSearchConfig,
  VALUE_TYPES,
} from "@tenon/contracts";

import { defineTableConfig } from "../factories/table-config.factory.ts";
import type { TableSearchController } from "./use-table-search.ts";
import { useTableSearch } from "./use-table-search.ts";

// Real list bindings exercise contract inference without importing route-owned instances.
const userTableConfig = defineTableConfig(userSearchConfig, {
  queryOptions: getUserListQueryOptions,
});
const auditLogTableConfig = defineTableConfig(auditLogSearchConfig, {
  pagination: "cursor",
  queryOptions: getAuditLogListQueryOptions,
});

const DEFINITION = createSearchConfig({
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
type Page = z.output<typeof DEFINITION.offsetOutput>;
type Key = readonly ["records", Input];
// Only the transport is faked; normalization, keys, seeding and cancellation stay real.
const request = vi.fn<(input: Input, context: QueryFunctionContext<Key>) => Promise<Page>>();
// A module-shaped factory owns normalization and canonical cache keys.
function getRecordListQueryOptions(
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
const BINDING = defineTableConfig(DEFINITION, { queryOptions: getRecordListQueryOptions });
const SCHEMA = BINDING.searchSchema;
type Search = z.output<typeof SCHEMA>;
type Controller = TableSearchController<typeof BINDING>;
const FOREIGN = { tenant: "one", childTab: "activity", selection: ["a", "b"] };
const START: Search = {
  page: 3,
  pageSize: 100,
  sort: "-priority",
  q: "Original",
  status: "ready",
  enabled: true,
  rank: 7,
  code: "kept",
};
const { page: _page, ...RESET_PAGE } = START;
const EFFECTIVE = {
  page: 2,
  pageSize: 50,
  total: 51,
  pageCount: 2,
  hasNextPage: false,
  hasPreviousPage: true,
};
const FIRST_PAGE: Page = {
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
let root: Root | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry; navigation options are asserted and real scrolling stays with Ego.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  // Each read answers at its own position, so only a test's chosen response corrects it.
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
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Use Router's public serializer so booleans, numbers, empty strings and JSON fields follow real URLs.
function href(search: Record<string, unknown>, path = "/teams/a/records/one") {
  return `${path}${defaultStringifySearch(search)}#details`;
}

// Real Router transitions can finish after the event; observe only committed React state.
async function waitForTable(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}

// A parent-rendered list remains visible while its child blocks navigation; no production route seam is needed.
async function mountTable({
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const content = (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await act(async () => root?.render(strict ? <StrictMode>{content}</StrictMode> : content));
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

const CONTROLS: {
  name: string;
  change: (table: Controller) => void | Promise<void>;
  expected: Search;
  replace?: boolean;
}[] = [
  {
    name: "keyword",
    change: (table) => table.setSearch({ q: " New " }),
    expected: { ...RESET_PAGE, q: "New" },
    replace: true,
  },
  {
    name: "enum quick filter",
    change: (table) => table.setSearch({ status: "queued" }),
    expected: { ...RESET_PAGE, status: "queued" },
  },
  {
    name: "false quick filter",
    change: (table) => table.setSearch({ enabled: false }),
    expected: { ...RESET_PAGE, enabled: false },
  },
  {
    name: "zero quick filter",
    change: (table) => table.setSearch({ rank: 0 }),
    expected: { ...RESET_PAGE, rank: 0 },
  },
  {
    name: "empty-string quick filter",
    change: (table) => table.setSearch({ code: "" }),
    expected: { ...RESET_PAGE, code: "" },
  },
  {
    name: "advanced filter",
    change: (table) =>
      table.setSearch({
        filter: {
          combinator: "and",
          rules: [{ field: "title", operator: "contains", value: "New" }],
        },
      }),
    expected: {
      ...RESET_PAGE,
      filter: {
        combinator: "and",
        rules: [{ field: "title", operator: "contains", value: "New" }],
      },
    },
  },
  {
    name: "clear advanced filter",
    change: (table) => table.setSearch({ filter: undefined }),
    expected: { ...RESET_PAGE, filter: undefined },
  },
  {
    name: "sort",
    change: (table) => table.setSearch({ sort: "priority" }),
    expected: { ...RESET_PAGE, sort: "priority" },
  },
  {
    name: "explicit default sort",
    change: (table) => table.setSearch({ sort: "title" }),
    expected: { ...RESET_PAGE, sort: "title" },
  },
  {
    name: "page",
    change: (table) => table.setSearch({ page: 2 }),
    expected: { ...START, page: 2 },
  },
  {
    name: "page size",
    change: (table) => table.setSearch({ pageSize: 20 }),
    expected: { ...RESET_PAGE, pageSize: 20 },
  },
  {
    name: "clear filters",
    change: (table) => table.clearFilters(),
    expected: { pageSize: 100, sort: "-priority" },
  },
  {
    name: "full replacement",
    change: (table) => table.replaceSearch({ q: "Only", status: "queued" }),
    expected: { q: "Only", status: "queued" },
  },
  {
    name: "default replacement",
    change: (table) => table.replaceSearch({ page: 1, pageSize: 50, q: "", sort: undefined }),
    expected: {},
  },
];

it.each(CONTROLS)(
  "preserves the child URL, foreign search and application state for $name",
  async ({ change, expected, replace }) => {
    expect(CONTROLS).toHaveLength(14);
    const { table, router, history, navigate } = await mountTable();
    expect(navigate).not.toHaveBeenCalled();
    await act(async () => {
      await change(table());
    });
    const location = router.parseLocation(history.location);
    const normalized = SCHEMA.parse(expected);
    expect(table().search).toStrictEqual(normalized);
    expect({ ...location.search }).toStrictEqual({ ...FOREIGN, ...normalized });
    expect(location.pathname).toBe("/teams/a/records/one");
    expect(location.hash).toBe("details");
    expect(location.state.tabNavigationId).toBe("preserved");
    expect(history.length).toBe(replace ? 1 : 2);
    expect(navigate).toHaveBeenLastCalledWith(
      expect.objectContaining({ resetScroll: false, replace: Boolean(replace) }),
    );
    const parameters = new URLSearchParams(history.location.search);
    for (const key of Object.keys(location.search)) {
      expect(parameters.getAll(key)).toHaveLength(1);
    }
    expect(table().input).not.toHaveProperty("tenant");
    expect(table().input).not.toHaveProperty("childTab");
  },
);

it("keeps parent controls available while a different child is loading", async () => {
  const { table, router, history, blocked } = await mountTable();
  const previous = table();
  let navigation: Promise<void> | undefined;
  let update: Promise<void> | void;
  await act(async () => {
    navigation = router.navigate({
      href: href({ ...FOREIGN, q: "New", hold: true }, "/teams/a/records/two"),
    });
  });
  await act(async () => {
    update = previous.setSearch({ rank: 0 });
  });
  expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
    ...FOREIGN,
    q: "New",
    hold: true,
    rank: 0,
  });
  expect(history.location.pathname).toBe("/teams/a/records/two");
  await act(async () => {
    blocked.resolve();
    await navigation;
    await update;
  });
  expect(table().search.q).toBe("New");
});

it("repairs only invalid owned values with replace and does not loop on foreign fields or key order", async () => {
  const { table, router, history, navigate } = await mountTable({
    initialHref: href({
      q: " New ",
      ...FOREIGN,
      page: 1,
      pageSize: 999,
      status: "invalid",
    }),
  });
  await waitForTable(() => expect(table().search).toStrictEqual({ q: "New" }));
  expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
    ...FOREIGN,
    q: "New",
  });
  expect(history.length).toBe(1);
  expect(navigate).toHaveBeenCalledOnce();
  await act(async () => {
    await table().replaceSearch({ q: "New" });
  });
  expect(navigate).toHaveBeenCalledOnce();
});

it("corrects a fresh differing response with replace, keeping explicit sort, foreign values, hash and state", async () => {
  request.mockResolvedValueOnce({ items: [], pagination: EFFECTIVE });
  const { table, router, history, navigate } = await mountTable();
  const corrected = SCHEMA.parse({ ...START, page: 2, pageSize: 50 });
  await waitForTable(() => expect(table().search).toStrictEqual(corrected));
  expect(table().search).not.toHaveProperty("pageSize");
  expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
    ...FOREIGN,
    ...corrected,
  });
  expect(history.length).toBe(1);
  expect(router.state.location.hash).toBe("details");
  expect(history.location.state.tabNavigationId).toBe("preserved");
  expect(navigate).toHaveBeenCalledOnce();
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ replace: true }));
  expect(request).toHaveBeenCalledOnce();
  expect(table().query.data?.pagination).toStrictEqual(EFFECTIVE);
});

const NEWER_SEARCHES = [
  { name: "a new keyword and page", search: { ...FOREIGN, q: "New", page: 99 } },
  {
    name: "only a new keyword at the same page and size",
    search: { ...FOREIGN, ...START, q: "New" },
  },
];
it.each(NEWER_SEARCHES)(
  "does not correct over a newer raw navigation with $name while the old match is displayed",
  async ({ search }) => {
    expect(NEWER_SEARCHES).toHaveLength(2);
    const pending = Promise.withResolvers<Page>();
    request.mockReturnValueOnce(pending.promise);
    const { table, router, history, navigate, blocked } = await mountTable();
    let navigation: Promise<void> | undefined;
    await act(async () => {
      navigation = router.navigate({ href: href({ ...search, hold: true }) });
    });
    expect(router.parseLocation(history.location).search.q).toBe("New");
    expect(table().search.q).toBe("Original");
    const calls = navigate.mock.calls.length;
    await act(async () => pending.resolve({ items: [], pagination: EFFECTIVE }));
    await waitForTable(() => expect(table().query.data?.pagination).toStrictEqual(EFFECTIVE));
    expect(navigate).toHaveBeenCalledTimes(calls);
    expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
      ...search,
      hold: true,
    });
    await act(async () => {
      blocked.resolve();
      await navigation;
    });
    expect(table().search.q).toBe("New");
  },
);

it("normalizes newer raw values instead of writing an old rendered match over them", async () => {
  const { table, router, history, blocked } = await mountTable();
  let navigation: Promise<void> | undefined;
  await act(async () => {
    navigation = router.navigate({
      href: href({ ...FOREIGN, q: "New", pageSize: 999, hold: true }),
    });
  });
  await waitForTable(() =>
    expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
      ...FOREIGN,
      q: "New",
      hold: true,
    }),
  );
  expect(table().search.q).toBe("Original");
  await act(async () => {
    blocked.resolve();
    await navigation;
  });
  await waitForTable(() => expect(table().search.q).toBe("New"));
});

it("ignores a controller whose owner left the raw route branch, including after a later remount", async () => {
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValueOnce(pending.promise);
  const { table, router, history, blocked } = await mountTable();
  const previous = table();
  let navigation: Promise<void> | undefined;
  await act(async () => {
    navigation = router.navigate({ href: href({ hold: true, sentinel: "outside" }, "/outside") });
  });
  const outside = history.location.href;
  await act(async () => {
    await previous.setSearch({ q: "Wrong" });
    await previous.replaceSearch({ page: 99 });
    await previous.clearFilters();
    pending.resolve({ items: [], pagination: EFFECTIVE });
  });
  await waitForTable(() => expect(table().query.data?.pagination).toStrictEqual(EFFECTIVE));
  expect(history.location.href).toBe(outside);
  await act(async () => {
    blocked.resolve();
    await navigation;
  });
  await act(async () => {
    await router.navigate({ href: href({ ...FOREIGN, q: "Remounted" }) });
  });
  await act(async () => {
    await previous.setSearch({ q: "Wrong again" });
  });
  expect(table().search.q).toBe("Remounted");
});

it("rejects an old dynamic parent owner even when the new route uses identical list input", async () => {
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValueOnce(pending.promise);
  const { table, router, history, blocked } = await mountTable();
  let navigation: Promise<void> | undefined;
  await act(async () => {
    navigation = router.navigate({
      href: href({ ...FOREIGN, ...START, hold: true }, "/teams/b/records/one"),
    });
  });
  const target = history.location.href;
  await act(async () => pending.resolve({ items: [], pagination: EFFECTIVE }));
  await waitForTable(() => expect(table().query.data?.pagination).toStrictEqual(EFFECTIVE));
  expect(history.location.href).toBe(target);
  await act(async () => {
    blocked.resolve();
    await navigation;
  });
});

it("composes memory updates against current state, keeps instances independent and never writes URL state", async () => {
  const { table, router, history, navigate } = await mountTable({
    memory: true,
    second: true,
    initialHref: href({ ...FOREIGN, page: "broken", pageSize: 999, q: "URL only" }),
  });
  expect(table().search).toStrictEqual({});
  expect(table().input).toStrictEqual({
    pagination: "offset",
    page: 1,
    pageSize: 50,
    sort: "title",
  });
  const originalHref = history.location.href;
  const initial = table();
  await act(async () => {
    void initial.setSearch({ status: "queued" });
    void initial.setSearch({ enabled: false });
    void initial.setSearch({ rank: 0 });
    void initial.setSearch({ code: "" });
    void initial.setSearch({ q: "Local" });
    void initial.setSearch({ page: 3 });
  });
  expect(table().search).toStrictEqual({
    status: "queued",
    enabled: false,
    rank: 0,
    code: "",
    q: "Local",
    page: 3,
  });
  expect(table("second").search).toStrictEqual({});
  expect(history.location.href).toBe(originalHref);
  expect(history.length).toBe(1);
  expect(navigate).not.toHaveBeenCalled();
  await act(async () => {
    void initial.setSearch({ status: "ready" });
  });
  expect(table().search.status).toBe("ready");
  expect(table().search).not.toHaveProperty("page");
  await act(async () => {
    void table().replaceSearch({ q: "Replaced", sort: "-priority", pageSize: 100 });
    void table().clearFilters();
  });
  expect(table().search).toStrictEqual({ sort: "-priority", pageSize: 100 });
  expect(navigate).not.toHaveBeenCalled();
  expect(router.parseLocation(history.location).search.page).toBe("broken");
});

it("retains mounted memory through unrelated navigation and Back/Forward, then resets on remount", async () => {
  const { table, router, history, navigate } = await mountTable({ memory: true });
  await act(async () => {
    void table().setSearch({ q: "Local", rank: 0 });
  });
  const memory = table().search;
  await act(async () => {
    await router.navigate({ href: href({ ...FOREIGN, q: "Other URL" }, "/teams/a/records/two") });
  });
  expect(table().search).toBe(memory);
  await act(async () => history.back());
  await waitForTable(() => expect(router.state.location.pathname).toBe("/teams/a/records/one"));
  expect(table().search).toBe(memory);
  await act(async () => history.forward());
  await waitForTable(() => expect(router.state.location.pathname).toBe("/teams/a/records/two"));
  expect(table().search).toBe(memory);
  expect(navigate).toHaveBeenCalledOnce();
  await act(async () => {
    await router.navigate({ href: "/outside" });
  });
  await act(async () => {
    await router.navigate({ href: href({ ...FOREIGN, q: "Ignored on remount" }) });
  });
  expect(table().search).toStrictEqual({});
});

it("rejects an invalid numeric filter without replacing the applied source", async () => {
  const { table } = await mountTable({ memory: true });
  const filter = {
    combinator: "and" as const,
    rules: [{ field: "priority" as const, operator: ">=" as const, value: "invalid" }],
  };
  // The existing contract types correlate field names, not each field/value pair; runtime validation is authoritative.
  expect(() => table().setSearch({ q: "Keep", filter })).toThrow(/expected number/);
  expect(table().search).toStrictEqual({});
  expect(table().input).not.toHaveProperty("filter");
  expect(DEFINITION.offsetInput.safeParse({ filter }).success).toBe(false);
});

it("corrects page 99 with one read, preserves foreign URL values and reuses seeded data", async () => {
  request.mockResolvedValueOnce(FIRST_PAGE);
  const { table, router, navigate } = await mountTable({
    initialHref: href({ ...FOREIGN, page: 99 }),
  });
  await waitForTable(() => expect({ ...router.state.location.search }).toStrictEqual(FOREIGN));
  expect(request).toHaveBeenCalledOnce();
  expect(table().input.page).toBe(1);
  expect(table().query.data).toBe(FIRST_PAGE);
  expect(table().query.isFetchedAfterMount).toBe(false);
  expect(router.state.location.hash).toBe("details");
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ replace: true }));
});

it("corrects one successful page-99 request under StrictMode after the aborted rehearsal", async () => {
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValue(pending.promise);
  const { table } = await mountTable({ strict: true, initialHref: href({ ...FOREIGN, page: 99 }) });
  expect(request.mock.calls.filter(([, context]) => context.signal.aborted)).toHaveLength(1);
  expect(request.mock.calls.filter(([, context]) => !context.signal.aborted)).toHaveLength(1);
  await act(async () => pending.resolve(FIRST_PAGE));
  await waitForTable(() => expect(table().input.page).toBe(1));
  expect(request).toHaveBeenCalledTimes(2);
  expect(table().query.isFetchedAfterMount).toBe(false);
});

it.each([false, true])(
  "corrects memory page 99 with one read and reuses seeded data without a URL write (strict=%s)",
  async (strict) => {
    // Keep the seeded page inside the real one-second freshness window even under concurrent test load.
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const { table, history, navigate } = await mountTable({
      memory: true,
      strict,
      initialHref: href(FOREIGN),
    });
    await waitForTable(() => expect(table().query.isSuccess).toBe(true));
    const initialReads = request.mock.calls.length;
    const originalHref = history.location.href;
    request.mockResolvedValueOnce(FIRST_PAGE);
    await act(async () => table().setSearch({ page: 99 }));
    await waitForTable(() => expect(table().input.page).toBe(1));
    expect(table().search).toStrictEqual({});
    expect(request).toHaveBeenCalledTimes(initialReads + 1);
    // The seed shares structure with the page read at mount, so compare its value rather than identity.
    expect(table().query.data).toStrictEqual(FIRST_PAGE);
    expect(table().query.isFetchedAfterMount).toBe(false);
    expect(history.location.href).toBe(originalHref);
    expect(navigate).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "settles a judged size outside the list's page-size options without a write (memory=%s)",
  async (memory) => {
    request.mockResolvedValueOnce({
      items: [],
      pagination: { ...FIRST_PAGE.pagination, pageSize: 10 },
    });
    const { table, history, navigate } = await mountTable({ memory, initialHref: href(FOREIGN) });
    const originalHref = history.location.href;
    await waitForTable(() => expect(table().query.isSuccess).toBe(true));
    expect(table().query.data?.pagination.pageSize).toBe(10);
    expect(table().search).toStrictEqual({});
    expect(request).toHaveBeenCalledOnce();
    expect(history.location.href).toBe(originalHref);
    expect(navigate).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "aborted A cannot correct newer B or seed its effective key (memory=%s)",
  async (memory) => {
    const { table, queryClient } = await mountTable({ memory, initialHref: href(FOREIGN) });
    await waitForTable(() => expect(table().query.isSuccess).toBe(true));
    const first = Promise.withResolvers<Page>();
    const second = Promise.withResolvers<Page>();
    request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await act(async () => table().replaceSearch({ q: "A", page: 99 }));
    await waitForTable(() => expect(request).toHaveBeenCalledTimes(2));
    await act(async () => table().replaceSearch({ q: "B", page: 3 }));
    await waitForTable(() => expect(request).toHaveBeenCalledTimes(3));
    expect(request.mock.calls[1]?.[1].signal.aborted).toBe(true);
    expect(table().input.page).toBe(3);
    await act(async () =>
      second.resolve({
        ...FIRST_PAGE,
        pagination: {
          ...FIRST_PAGE.pagination,
          page: 3,
          total: 101,
          pageCount: 3,
          hasPreviousPage: true,
        },
      }),
    );
    await waitForTable(() => expect(table().query.isSuccess).toBe(true));
    await act(async () => first.resolve(FIRST_PAGE));
    expect(table().input).toMatchObject({ q: "B", page: 3 });
    expect(
      queryClient.getQueryData(getRecordListQueryOptions({ q: "A" }).queryKey),
    ).toBeUndefined();
  },
);

it("ignores unobserved cached source data until a fresh read completes", async () => {
  const { table, queryClient } = await mountTable({ initialHref: href(FOREIGN) });
  await waitForTable(() => expect(table().query.isSuccess).toBe(true));
  queryClient.setQueryData(getRecordListQueryOptions({ page: 99 }).queryKey, FIRST_PAGE);
  await act(async () => table().setSearch({ page: 99 }));
  expect(table().query.isFetchedAfterMount).toBe(false);
  expect(table().input.page).toBe(99);
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValueOnce(pending.promise);
  let refresh: ReturnType<Controller["query"]["refetch"]> | undefined;
  await act(async () => {
    refresh = table().query.refetch();
  });
  await waitForTable(() => expect(table().query.isFetching).toBe(true));
  expect(table().input.page).toBe(99);
  await act(async () => {
    pending.resolve(FIRST_PAGE);
    await refresh;
  });
  await waitForTable(() => expect(table().input.page).toBe(1));
  expect(request).toHaveBeenCalledTimes(2);
});

const DELETION_CASES = [
  { memory: false, strict: false },
  { memory: true, strict: false },
  { memory: false, strict: true },
  { memory: true, strict: true },
];
it.each(DELETION_CASES)(
  "corrects final-page deletion with one invalidation read (memory=$memory, strict=$strict)",
  async ({ memory, strict }) => {
    expect(DELETION_CASES).toHaveLength(4);
    // Keep the correction inside the real one-second freshness window even under concurrent test load.
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const { table, queryClient } = await mountTable({
      memory,
      strict,
      initialHref: href(FOREIGN),
    });
    await waitForTable(() => expect(table().query.isSuccess).toBe(true));
    const initialReads = request.mock.calls.length;
    await act(async () => table().setSearch({ page: 2 }));
    await waitForTable(() => expect(table().query.data?.pagination.page).toBe(2));
    request.mockResolvedValue(FIRST_PAGE);
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ["records"] });
    });
    await waitForTable(() => expect(table().input.page).toBe(1));
    expect(table().search).not.toHaveProperty("page");
    expect(request).toHaveBeenCalledTimes(initialReads + 2);
    await act(async () => {
      await table().query.refetch();
    });
    expect(request).toHaveBeenCalledTimes(initialReads + 3);
  },
);

it("retains real list inference and accepts only a binding with its own scope", () => {
  // Compile actual hook consumers without adding test-only production props or alternative declarations.
  function useTypedConsumers() {
    const synthetic = useTableSearch(BINDING);
    expectTypeOf(synthetic.pagination).toEqualTypeOf<"offset">();
    const users = useTableSearch(userTableConfig, {
      scope: { roles: "019a17e4-3c4b-7000-8000-000000000010" },
    });
    expectTypeOf(users.input).toEqualTypeOf<z.output<typeof userSearchConfig.offsetInput>>();
    expectTypeOf(users.query.data).toEqualTypeOf<
      z.output<typeof userSearchConfig.offsetOutput> | undefined
    >();
    const logs = useTableSearch(auditLogTableConfig, { scope: { targetId: undefined } });
    expectTypeOf(logs.input).toEqualTypeOf<z.output<typeof auditLogSearchConfig.cursorInput>>();
    expectTypeOf(logs.pagination).toEqualTypeOf<"cursor">();
    // @ts-expect-error A raw contracts config has no fixed mode or query options.
    useTableSearch(DEFINITION);
    // @ts-expect-error The binding fixes the pagination mode.
    useTableSearch(BINDING, { pagination: "cursor" });
    // @ts-expect-error A scope cannot write list-owned search.
    useTableSearch(userTableConfig, { scope: { page: 2 } });
    // @ts-expect-error A scope belongs to its own list's request.
    useTableSearch(BINDING, { scope: { roles: "019a17e4-3c4b-7000-8000-000000000010" } });
    // @ts-expect-error The controller discovers its rendering route rather than accepting it.
    useTableSearch(BINDING, { route: "records" });
    // @ts-expect-error Hooks are called by the consumer, never passed as values to this controller.
    useTableSearch(BINDING, useGetUserList);
    // @ts-expect-error Undeclared quick values cannot be committed.
    void synthetic.setSearch({ status: "deleted" });
    // @ts-expect-error Sort keys come from the declaration.
    void synthetic.setSearch({ sort: "hidden" });
    const invalidRule = { field: "hidden", operator: ">=", value: 0 } as const;
    const invalidFilter = { combinator: "and" as const, rules: [invalidRule] };
    // @ts-expect-error Only declared field keys may enter the filter tree.
    void synthetic.setSearch({ filter: invalidFilter });
    // @ts-expect-error Private keyword ownership is absent from the public controller.
    void synthetic.keywordDraftScope;
    // @ts-expect-error Correction is wired inside the controller, not called by its consumers.
    void synthetic.correctPagination;
  }
  expectTypeOf(useTypedConsumers).toBeFunction();
});
