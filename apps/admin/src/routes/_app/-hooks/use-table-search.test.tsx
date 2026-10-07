// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { useGetUserList } from "#/lib/apis/user/get-user-list.api.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import {
  defineListQuery,
  FILTER_FIELD_TYPES,
  LIST_PAGINATION,
  userListDefinition,
} from "@tenon/contracts";

import { useTableSearch } from "./use-table-search.ts";

const DEFINITION = defineListQuery({
  item: z.object({
    id: z.string(),
    title: z.string(),
    priority: z.number(),
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    code: z.string(),
    createdAt: z.string(),
  }),
  pagination: LIST_PAGINATION.OFFSET,
  search: ["title"],
  quickFilters: {
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    code: z.string(),
  },
  filters: {
    title: { type: FILTER_FIELD_TYPES.TEXT },
    priority: { type: FILTER_FIELD_TYPES.NUMBER },
    createdAt: { type: FILTER_FIELD_TYPES.DATE },
  },
  sort: ["title", "priority"],
  defaultSort: "title",
  defaultPageSize: 50,
});
const SCHEMA = createListSearchSchema(DEFINITION);
type Search = z.output<typeof SCHEMA>;
type Controller = ReturnType<typeof useTableSearch<typeof DEFINITION>>;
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
  filter: { combinator: "and", rules: [{ field: "priority", operator: ">=", value: 0 }] },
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
let root: Root | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry; navigation options are asserted and real scrolling stays with Ego.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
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
} = {}) {
  const captured = new Map<string, Controller>();
  const blocked = Promise.withResolvers<void>();
  // Expose committed controller results through a test-only capture, not production injection props.
  function Probe({ name, syncToUrl }: { name: string; syncToUrl: boolean }) {
    const table = useTableSearch(DEFINITION, { syncToUrl });
    expectTypeOf(table.search.status).toEqualTypeOf<"queued" | "ready" | undefined>();
    expectTypeOf(table.search.enabled).toEqualTypeOf<boolean | undefined>();
    expectTypeOf(table.input).toEqualTypeOf<z.output<typeof DEFINITION.input>>();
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
  await act(async () => root?.render(<RouterProvider router={router} />));
  // A missing capture indicates a route or render failure instead of inventing a controller result.
  function table(name = "first") {
    const value = captured.get(name);
    if (!value) {
      throw new Error(`Expected the mounted ${name} table`);
    }
    return value;
  }
  return { router, history, table, navigate, blocked };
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
      filter: {
        combinator: "and",
        rules: [
          { field: "priority", operator: ">=", value: 0 },
          { field: "hidden", operator: "=", value: "no" },
        ],
      },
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

it("preserves explicit sort while correcting effective pagination only for the complete current input", async () => {
  const { table, router, history, navigate } = await mountTable();
  const source = table().input;
  await act(async () => {
    await table().correctPagination(EFFECTIVE, source);
  });
  expect(table().search).toStrictEqual(SCHEMA.parse({ ...START, page: 2, pageSize: 50 }));
  expect(table().search).not.toHaveProperty("pageSize");
  expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
    ...FOREIGN,
    ...SCHEMA.parse({ ...START, page: 2, pageSize: 50 }),
  });
  expect(history.length).toBe(1);
  expect(router.state.location.hash).toBe("details");
  expect(history.location.state.tabNavigationId).toBe("preserved");
  await act(async () => {
    await table().setSearch({ status: "queued" });
  });
  const current = table().search;
  const calls = navigate.mock.calls.length;
  await act(async () => {
    await table().correctPagination(EFFECTIVE, source);
  });
  expect(table().search).toStrictEqual(current);
  expect(navigate).toHaveBeenCalledTimes(calls);
});

it("does not overwrite a newer raw navigation while an old parent match is still displayed", async () => {
  const { table, router, history, blocked } = await mountTable();
  const previous = table();
  let navigation: Promise<void> | undefined;
  await act(async () => {
    navigation = router.navigate({ href: href({ ...FOREIGN, q: "New", page: 99, hold: true }) });
  });
  expect(router.parseLocation(history.location).search.q).toBe("New");
  expect(table().search.q).toBe("Original");
  await act(async () => {
    await previous.correctPagination(EFFECTIVE, previous.input);
  });
  expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
    ...FOREIGN,
    q: "New",
    page: 99,
    hold: true,
  });
  await act(async () => {
    blocked.resolve();
    await navigation;
  });
  expect(table().search.q).toBe("New");
});

it.each([false, true])(
  "rejects stale filters even when page and size match in memory mode %s",
  async (memory) => {
    const { table, navigate } = await mountTable({ memory, initialHref: href(FOREIGN) });
    const source = table().input;
    await act(async () => {
      await table().setSearch({
        filter: { combinator: "and", rules: [{ field: "priority", operator: ">=", value: 0 }] },
      });
    });
    expect(table().input.page).toBe(source.page);
    expect(table().input.pageSize).toBe(source.pageSize);
    const current = table().search;
    const calls = navigate.mock.calls.length;
    await act(async () => {
      await table().correctPagination(EFFECTIVE, source);
    });
    expect(table().search).toBe(current);
    expect(navigate).toHaveBeenCalledTimes(calls);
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
    await previous.correctPagination(EFFECTIVE, previous.input);
  });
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
  const { table, router, history, blocked } = await mountTable();
  const previous = table();
  let navigation: Promise<void> | undefined;
  await act(async () => {
    navigation = router.navigate({
      href: href({ ...FOREIGN, ...START, hold: true }, "/teams/b/records/one"),
    });
  });
  const target = history.location.href;
  await act(async () => {
    await previous.correctPagination(EFFECTIVE, previous.input);
  });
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
  expect(table().input).toStrictEqual({ page: 1, pageSize: 50, sort: "title" });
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
  const requestedInput = table().input;
  await act(async () => {
    void initial.setSearch({ status: "ready" });
    void initial.correctPagination(EFFECTIVE, requestedInput);
  });
  expect(table().search.status).toBe("ready");
  expect(table().search).not.toHaveProperty("page");
  await act(async () => {
    void table().correctPagination(EFFECTIVE, table().input);
  });
  expect(table().search.page).toBe(2);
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

it("drops a whole invalid numeric filter at the actual schema boundary", async () => {
  const { table } = await mountTable({ memory: true });
  const filter = {
    combinator: "and" as const,
    rules: [{ field: "priority" as const, operator: ">=" as const, value: "invalid" }],
  };
  // The existing contract types correlate field names, not each field/value pair; runtime validation is authoritative.
  await act(async () => {
    void table().setSearch({ q: "Keep", filter });
  });
  expect(table().search).toStrictEqual({ q: "Keep" });
  expect(table().input).not.toHaveProperty("filter");
  expect(DEFINITION.input.safeParse({ filter }).success).toBe(false);
});

it("retains real Users inference and rejects unsupported public controller arguments and field keys", () => {
  const cursor = defineListQuery({ ...DEFINITION, pagination: LIST_PAGINATION.CURSOR });
  // Compile actual hook consumers without adding test-only production props or alternative declarations.
  function useTypedConsumers() {
    const synthetic = useTableSearch(DEFINITION);
    const users = useTableSearch(userListDefinition);
    const query = useGetUserList(users.input);
    expectTypeOf(users.input).toEqualTypeOf<z.output<typeof userListDefinition.input>>();
    expectTypeOf(query.data).toEqualTypeOf<
      z.output<typeof userListDefinition.output> | undefined
    >();
    // @ts-expect-error Cursor lists need their own controller once supported.
    useTableSearch(cursor);
    // @ts-expect-error The controller discovers its rendering route rather than accepting it.
    useTableSearch(DEFINITION, { route: "records" });
    // @ts-expect-error Hooks are called by the consumer, never passed as values to this controller.
    useTableSearch(DEFINITION, useGetUserList);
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
    // @ts-expect-error Pagination mode comes from the definition, not a controller option.
    useTableSearch(DEFINITION, { pagination: "offset" });
  }
  expectTypeOf(useTypedConsumers).toBeFunction();
});
