import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { Profiler, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { defineTableConfig } from "../../factories/table-config.factory.ts";
import { useTableActions } from "../../hooks/use-table-actions.tsx";
import { useTableSearch } from "../../hooks/use-table-search.ts";
import { TenonTable } from "../../tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "../../tenon-table.tsx";
import { TableView } from "../table-view/table-view.tsx";

const DEFINITION = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true } },
  defaultSort: "name",
});
type Page = z.output<typeof DEFINITION.offsetOutput>;
const ITEMS = [
  { id: "a", name: "Ada" },
  { id: "b", name: "Bea" },
  { id: "c", name: "Cy" },
];
const PAGINATION = {
  page: 1,
  pageSize: 20,
  total: 3,
  pageCount: 1,
  hasPreviousPage: false,
  hasNextPage: false,
};
// Each response is new JSON, as from the API; a descending request lists the rows in reverse. The
// rows stay while the next order loads, as the list APIs keep their previous page.
const BINDING = defineTableConfig(DEFINITION, {
  queryOptions: (input) => ({
    queryKey: ["render-rows", input],
    queryFn: async (): Promise<Page> => ({
      items: structuredClone(input.sort === "-name" ? ITEMS.toReversed() : ITEMS),
      pagination: PAGINATION,
    }),
    placeholderData: keepPreviousData,
  }),
});
// A source that hands back its own records, so a sort moves the same objects to new positions.
const KEPT_BINDING = defineTableConfig(DEFINITION, {
  queryOptions: (input) => ({
    queryKey: ["render-rows-kept", input],
    queryFn: async (): Promise<Page> => ({
      items: input.sort === "-name" ? ITEMS.toReversed() : ITEMS,
      pagination: PAGINATION,
    }),
    placeholderData: keepPreviousData,
    structuralSharing: false,
  }),
});
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
// Pages pass a stable row-open callback, which every body row depends on.
const openRow = vi.fn<(record: Page["items"][number]) => void>();

let cache: ReturnType<typeof createQueryClient> | undefined;
// Below 768px the table shows cards.
beforeEach(async () => {
  await page.viewport(1280, 800);
});
afterEach(() => {
  cache?.clear();
  cache = undefined;
});

const rerender = page.getByRole("button", { name: /^Re-render page/ });
// Each body row's text: its position, then its name.
function readRows() {
  return [...document.querySelectorAll("tbody tr")].map((row) => row.textContent);
}
// Each card's text: its name, then its position.
function readCards() {
  return [...document.querySelectorAll("article")].map((card) => card.textContent);
}

// Renders one page at `entry` under the app's router, Query and i18n providers.
async function mountPage(
  options: { path: string; validateSearch: z.ZodType; component: () => ReactNode },
  entry: string,
) {
  const base = createRootRoute();
  const route = createRoute({ getParentRoute: () => base, ...options });
  const router = createRouter({
    routeTree: base.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [entry] }),
  });
  await router.load();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const i18n = createI18n();
  await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return { i18n, router };
}

// The name cell's renderer counts every time a body row renders it; the position header's
// renderer counts every time DataTable renders its header. `renderDataRegion` wraps DataTable
// through the kit's own data-region seam.
async function mountRows(
  binding: typeof BINDING = BINDING,
  renderDataRegion?: (region: ReactNode) => ReactNode,
  layout?: "cards",
) {
  const renders = { name: 0, header: 0 };
  let actions: ReturnType<typeof useTableActions> | undefined;
  const columns = HELPER.columns([
    HELPER.display({
      id: "position",
      header: () => {
        renders.header += 1;
        return "#";
      },
      cell: ({ row }) => row.index + 1,
    }),
    HELPER.accessor("name", {
      header: "Name",
      cell: (info) => {
        renders.name += 1;
        return info.getValue();
      },
    }),
  ]);
  // A list page whose button re-renders it without changing the table's data. It also follows
  // the router's status, which a sort changes without changing the table, as the app's page
  // guard seal does.
  function PageView() {
    const [count, setCount] = useState(0);
    const status = useRouterState({ select: (state) => state.status });
    const table = useTableSearch(binding);
    const tableActions = useTableActions({ query: table.query });
    useEffect(() => {
      actions = tableActions;
    }, [tableActions]);
    return (
      <>
        <button type="button" data-status={status} onClick={() => setCount(count + 1)}>
          Re-render page {count}
        </button>
        <TableView
          table={table}
          actions={tableActions}
          columns={columns}
          label="Render rows"
          renderDataRegion={renderDataRegion}
          onRowOpen={openRow}
          layout={layout}
        />
      </>
    );
  }
  const { router } = await mountPage(
    { path: "rows", validateSearch: binding.searchSchema, component: PageView },
    "/rows",
  );
  await expect
    .poll(layout ? readCards : readRows)
    .toStrictEqual(layout ? ["Ada1", "Bea2", "Cy3"] : ["1Ada", "2Bea", "3Cy"]);
  return {
    router,
    renders,
    actions: () => {
      if (!actions) {
        throw new Error("Expected table actions");
      }
      return actions;
    },
  };
}

it("re-renders neither DataTable nor a body row when the page re-renders with the same table", async () => {
  const fixture = await mountRows();
  const before = { ...fixture.renders };
  await userEvent.click(rerender);
  // The table renders in the same commit as the button's new label.
  await expect.element(rerender).toHaveTextContent("Re-render page 1");
  expect(fixture.renders).toStrictEqual(before);
});

// A sort changes what DataTable shows three times at most: the sort, the fetch it starts, and the
// records with the fetch's end.
it("renders DataTable at most three times for one sort", async () => {
  const fixture = await mountRows();
  const descending = page.getByRole("button", { name: "Sort Name descending" });
  await expect.element(descending).toBeVisible();
  await expect
    .element(page.getByRole("group", { name: "Render rows" }))
    .toHaveAttribute("aria-busy", "false");
  const before = fixture.renders.header;
  await userEvent.click(descending);
  await expect.poll(readRows).toStrictEqual(["1Cy", "2Bea", "3Ada"]);
  await expect
    .element(page.getByRole("group", { name: "Render rows" }))
    .toHaveAttribute("aria-busy", "false");
  expect(fixture.renders.header - before).toBeLessThanOrEqual(3);
});

// Profiler counts every commit that reaches DataTable or anything under it, rows included.
it("commits the DataTable region at most three times for one sort", async () => {
  const profile = { commits: 0 };
  function profileRegion(region: ReactNode) {
    return (
      <Profiler id="data-table" onRender={() => (profile.commits += 1)}>
        {region}
      </Profiler>
    );
  }
  await mountRows(BINDING, profileRegion);
  const descending = page.getByRole("button", { name: "Sort Name descending" });
  await expect.element(descending).toBeVisible();
  await expect
    .element(page.getByRole("group", { name: "Render rows" }))
    .toHaveAttribute("aria-busy", "false");
  const before = profile.commits;
  await userEvent.click(descending);
  await expect.poll(readRows).toStrictEqual(["1Cy", "2Bea", "3Ada"]);
  await expect
    .element(page.getByRole("group", { name: "Render rows" }))
    .toHaveAttribute("aria-busy", "false");
  expect(profile.commits - before).toBeLessThanOrEqual(3);
});

it("re-renders neither DataCards nor a card when the page re-renders with the same table", async () => {
  const profile = { commits: 0 };
  const fixture = await mountRows(
    BINDING,
    (region) => (
      <Profiler id="data-cards" onRender={() => (profile.commits += 1)}>
        {region}
      </Profiler>
    ),
    "cards",
  );
  const before = { commits: profile.commits, name: fixture.renders.name };
  await userEvent.click(rerender);
  await expect.element(rerender).toHaveTextContent("Re-render page 1");
  expect({ commits: profile.commits, name: fixture.renders.name }).toStrictEqual(before);
});

// Cards have no header: a sort arrives through the address, as the cards' Sort menu commits it.
it("commits the DataCards region at most three times for one sort, rendering each card at most once", async () => {
  const profile = { commits: 0 };
  const fixture = await mountRows(
    BINDING,
    (region) => (
      <Profiler id="data-cards" onRender={() => (profile.commits += 1)}>
        {region}
      </Profiler>
    ),
    "cards",
  );
  const group = page.getByRole("group", { name: "Render rows" });
  await expect.element(group).toHaveAttribute("aria-busy", "false");
  const before = { commits: profile.commits, name: fixture.renders.name };
  fixture.router.history.push(`/rows${defaultStringifySearch({ sort: "-name" })}`);
  await expect.poll(readCards).toStrictEqual(["Cy1", "Bea2", "Ada3"]);
  await expect.element(group).toHaveAttribute("aria-busy", "false");
  expect(profile.commits - before.commits).toBeLessThanOrEqual(3);
  expect(fixture.renders.name - before.name).toBeLessThanOrEqual(ITEMS.length);
});

it("renders each row at most once when a sort returns its records", async () => {
  const fixture = await mountRows();
  const descending = page.getByRole("button", { name: "Sort Name descending" });
  await expect.element(descending).toBeVisible();
  const before = fixture.renders.name;
  await userEvent.click(descending);
  await expect.poll(readRows).toStrictEqual(["1Cy", "2Bea", "3Ada"]);
  await expect
    .element(page.getByRole("group", { name: "Render rows" }))
    .toHaveAttribute("aria-busy", "false");
  expect(fixture.renders.name - before).toBeLessThanOrEqual(ITEMS.length);
});

it("flashes a row that skipped the page's re-render", async () => {
  const fixture = await mountRows();
  await userEvent.click(rerender);
  await expect.element(rerender).toHaveTextContent("Re-render page 1");
  fixture.actions().onAcknowledged({ rowId: "b" });
  await expect
    .poll(() =>
      [...document.querySelectorAll("tbody tr.table-row-flash")].map((row) => row.textContent),
    )
    .toStrictEqual(["2Bea"]);
});

it("renders a moved row again when a sort keeps its record", async () => {
  await mountRows(KEPT_BINDING);
  await userEvent.click(page.getByRole("button", { name: "Sort Name descending" }));
  await expect.poll(readRows).toStrictEqual(["1Cy", "2Bea", "3Ada"]);
});

// A State quick filter whose selection reads a translated column choice and a page-labelled one.
const LABELLED = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string(), state: z.enum(["open", "closed"]) }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, sort: true },
    state: { valueType: VALUE_TYPES.ENUM, filter: true },
  },
  defaultSort: "name",
});
type LabelledPage = z.output<typeof LABELLED.offsetOutput>;
const LABELLED_BINDING = defineTableConfig(LABELLED, {
  queryOptions: (input) => ({
    queryKey: ["render-labels", input],
    queryFn: async (): Promise<LabelledPage> => ({
      items: [{ id: "a", name: "Ada", state: "open" }],
      pagination: { ...PAGINATION, total: 1 },
    }),
  }),
});
const LABELLED_HELPER = createColumnHelper<
  typeof TENON_TABLE_FEATURES,
  LabelledPage["items"][number]
>();
function labelledColumns(header: string) {
  return LABELLED_HELPER.columns([
    LABELLED_HELPER.accessor("name", { header: "Name" }),
    LABELLED_HELPER.accessor((row): string => row.state, {
      id: "state",
      header,
      meta: { valueType: { type: "enum", options: { open: { label: "common:actions.done" } } } },
    }),
  ]);
}
const COLUMNS = { before: labelledColumns("State"), after: labelledColumns("Status") };
const FILTER_LABELS = {
  before: { state: { options: [{ value: "closed", label: "Shut" }] } },
  after: { state: { options: [{ value: "closed", label: "Closed" }] } },
};

// A list page whose Rename button passes new columns and filter labels.
async function mountLabels() {
  function PageView() {
    const [version, setVersion] = useState<"before" | "after">("before");
    const table = useTableSearch(LABELLED_BINDING);
    return (
      <>
        <button type="button" onClick={() => setVersion("after")}>
          Rename
        </button>
        <TenonTable
          table={table}
          columns={COLUMNS[version]}
          filterLabels={FILTER_LABELS[version]}
          label="Labelled rows"
        />
      </>
    );
  }
  const { i18n } = await mountPage(
    { path: "labels", validateSearch: LABELLED_BINDING.searchSchema, component: PageView },
    `/labels${defaultStringifySearch({ state: ["open", "closed"] })}`,
  );
  await expect.poll(readRows).toStrictEqual(["AdaDone"]);
  return { i18n };
}

it("shows new columns, filter labels and language in the header and its quick filter", async () => {
  const fixture = await mountLabels();
  const filter = (name: string) => page.getByRole("button", { name, exact: true });
  await expect.element(filter("Filter State: Done, Shut")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Rename", exact: true }));
  await expect.element(filter("Filter Status: Done, Closed")).toBeVisible();
  await expect.element(page.getByRole("table").getByText("Status", { exact: true })).toBeVisible();
  await fixture.i18n.changeLanguage("zh-CN");
  await expect.element(filter("筛选Status: 完成, Closed")).toBeVisible();
  await expect.poll(readRows).toStrictEqual(["Ada完成"]);
});
