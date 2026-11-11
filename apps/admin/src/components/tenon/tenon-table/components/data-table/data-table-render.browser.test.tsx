import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { defineTableConfig } from "../../factories/table-config.factory.ts";
import { useTableActions } from "../../hooks/use-table-actions.ts";
import { useTableSearch } from "../../hooks/use-table-search.ts";
import { TenonTable } from "../../tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "../../tenon-table.tsx";

const DEFINITION = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true } },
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

let cache: ReturnType<typeof createQueryClient> | undefined;
afterEach(() => {
  cache?.clear();
  cache = undefined;
});

const rerender = page.getByRole("button", { name: /^Re-render page/ });
// Each body row's text: its position, then its name.
function readRows() {
  return [...document.querySelectorAll("tbody tr")].map((row) => row.textContent);
}

// The name cell's renderer counts every time a body row renders it.
async function mountRows(binding: typeof BINDING = BINDING) {
  const renders = { name: 0 };
  let actions: ReturnType<typeof useTableActions> | undefined;
  const columns = HELPER.columns([
    HELPER.display({ id: "position", header: "#", cell: ({ row }) => row.index + 1 }),
    HELPER.accessor("name", {
      header: "Name",
      cell: (info) => {
        renders.name += 1;
        return info.getValue();
      },
    }),
  ]);
  // A list page whose button re-renders it without changing the table's data.
  function PageView() {
    const [count, setCount] = useState(0);
    const table = useTableSearch(binding);
    const tableActions = useTableActions({ query: table.query });
    useEffect(() => {
      actions = tableActions;
    }, [tableActions]);
    return (
      <>
        <button type="button" onClick={() => setCount(count + 1)}>
          Re-render page {count}
        </button>
        <TenonTable table={table} actions={tableActions} columns={columns} label="Render rows" />
      </>
    );
  }
  const base = createRootRoute();
  const route = createRoute({
    getParentRoute: () => base,
    path: "rows",
    validateSearch: binding.searchSchema,
    component: PageView,
  });
  const router = createRouter({
    routeTree: base.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ["/rows"] }),
  });
  await router.load();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  await render(
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.poll(readRows).toStrictEqual(["1Ada", "2Bea", "3Cy"]);
  return {
    renders,
    actions: () => {
      if (!actions) {
        throw new Error("Expected table actions");
      }
      return actions;
    },
  };
}

it("re-renders no body row when the page re-renders with the same records", async () => {
  const fixture = await mountRows();
  const before = fixture.renders.name;
  await userEvent.click(rerender);
  // The table renders in the same commit as the button's new label.
  await expect.element(rerender).toHaveTextContent("Re-render page 1");
  expect(fixture.renders.name).toBe(before);
});

it("renders each row at most once when a sort returns its records", async () => {
  const fixture = await mountRows();
  // The first press only names the default ascending order; the second reverses it.
  await userEvent.click(page.getByRole("button", { name: "Sort Name ascending" }));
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
  await userEvent.click(page.getByRole("button", { name: "Sort Name ascending" }));
  await userEvent.click(page.getByRole("button", { name: "Sort Name descending" }));
  await expect.poll(readRows).toStrictEqual(["1Cy", "2Bea", "3Ada"]);
});
