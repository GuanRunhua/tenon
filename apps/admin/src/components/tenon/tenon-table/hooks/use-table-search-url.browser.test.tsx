import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import {
  cleanupTable,
  EFFECTIVE,
  FOREIGN,
  href,
  renderTable,
  request,
  RESET_PAGE,
  resetRequests,
  SCHEMA,
  START,
} from "#test/table-search.tsx";
import type { Controller, Page, Search } from "#test/table-search.tsx";

beforeEach(() => {
  resetRequests();
});
afterEach(() => {
  cleanupTable();
});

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
    const { table, router, history, navigate } = await renderTable();
    expect(navigate).not.toHaveBeenCalled();
    await change(table());
    const normalized = SCHEMA.parse(expected);
    await expect.poll(() => table().search).toStrictEqual(normalized);
    const location = router.parseLocation(history.location);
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
  const { table, router, history, blocked } = await renderTable();
  const previous = table();
  const navigation = router.navigate({
    href: href({ ...FOREIGN, q: "New", hold: true }, "/teams/a/records/two"),
  });
  // Router writes the location when navigation starts; the held child keeps it loading.
  await expect.poll(() => history.location.pathname).toBe("/teams/a/records/two");
  const update = previous.setSearch({ rank: 0 });
  await expect
    .poll(() => ({ ...router.parseLocation(history.location).search }))
    .toStrictEqual({ ...FOREIGN, q: "New", hold: true, rank: 0 });
  expect(history.location.pathname).toBe("/teams/a/records/two");
  blocked.resolve();
  await navigation;
  await update;
  await expect.poll(() => table().search.q).toBe("New");
});

it("repairs only invalid owned values with replace and does not loop on foreign fields or key order", async () => {
  const { table, router, history, navigate } = await renderTable({
    initialHref: href({
      q: " New ",
      ...FOREIGN,
      page: 1,
      pageSize: 999,
      status: "invalid",
    }),
  });
  await expect.poll(() => table().search).toStrictEqual({ q: "New" });
  expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
    ...FOREIGN,
    q: "New",
  });
  expect(history.length).toBe(1);
  expect(navigate).toHaveBeenCalledOnce();
  await table().replaceSearch({ q: "New" });
  expect(navigate).toHaveBeenCalledOnce();
});

it("corrects a fresh differing response with replace, keeping explicit sort, foreign values, hash and state", async () => {
  request.mockResolvedValueOnce({ items: [], pagination: EFFECTIVE });
  const { table, router, history, navigate } = await renderTable();
  const corrected = SCHEMA.parse({ ...START, page: 2, pageSize: 50 });
  await expect.poll(() => table().search).toStrictEqual(corrected);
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
    const { table, router, history, navigate, blocked } = await renderTable();
    const navigation = router.navigate({ href: href({ ...search, hold: true }) });
    await expect.poll(() => router.parseLocation(history.location).search.q).toBe("New");
    expect(table().search.q).toBe("Original");
    const calls = navigate.mock.calls.length;
    pending.resolve({ items: [], pagination: EFFECTIVE });
    // The controller's own effects run before the probe captures the render that shows the data.
    await expect.poll(() => table().query.data?.pagination).toStrictEqual(EFFECTIVE);
    expect(navigate).toHaveBeenCalledTimes(calls);
    expect({ ...router.parseLocation(history.location).search }).toStrictEqual({
      ...search,
      hold: true,
    });
    blocked.resolve();
    await navigation;
    await expect.poll(() => table().search.q).toBe("New");
  },
);

it("normalizes newer raw values instead of writing an old rendered match over them", async () => {
  const { table, router, history, blocked } = await renderTable();
  const navigation = router.navigate({
    href: href({ ...FOREIGN, q: "New", pageSize: 999, hold: true }),
  });
  await expect
    .poll(() => ({ ...router.parseLocation(history.location).search }))
    .toStrictEqual({ ...FOREIGN, q: "New", hold: true });
  expect(table().search.q).toBe("Original");
  blocked.resolve();
  await navigation;
  await expect.poll(() => table().search.q).toBe("New");
});

it("ignores a controller whose owner left the raw route branch, including after a later remount", async () => {
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValueOnce(pending.promise);
  const { table, router, history, blocked } = await renderTable();
  const previous = table();
  const navigation = router.navigate({
    href: href({ hold: true, sentinel: "outside" }, "/outside"),
  });
  await expect.poll(() => history.location.pathname).toBe("/outside");
  const outside = history.location.href;
  await previous.setSearch({ q: "Wrong" });
  await previous.replaceSearch({ page: 99 });
  await previous.clearFilters();
  pending.resolve({ items: [], pagination: EFFECTIVE });
  await expect.poll(() => table().query.data?.pagination).toStrictEqual(EFFECTIVE);
  expect(history.location.href).toBe(outside);
  blocked.resolve();
  await navigation;
  await router.navigate({ href: href({ ...FOREIGN, q: "Remounted" }) });
  await expect.poll(() => table().search.q).toBe("Remounted");
  const remounted = history.location.href;
  await previous.setSearch({ q: "Wrong again" });
  expect(table().search.q).toBe("Remounted");
  expect(history.location.href).toBe(remounted);
});

it("rejects an old dynamic parent owner even when the new route uses identical list input", async () => {
  const pending = Promise.withResolvers<Page>();
  request.mockReturnValueOnce(pending.promise);
  const { table, router, history, blocked } = await renderTable();
  const navigation = router.navigate({
    href: href({ ...FOREIGN, ...START, hold: true }, "/teams/b/records/one"),
  });
  await expect.poll(() => history.location.pathname).toBe("/teams/b/records/one");
  const target = history.location.href;
  pending.resolve({ items: [], pagination: EFFECTIVE });
  await expect.poll(() => table().query.data?.pagination).toStrictEqual(EFFECTIVE);
  expect(history.location.href).toBe(target);
  blocked.resolve();
  await navigation;
});
