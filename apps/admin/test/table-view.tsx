import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { onTestFinished, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { TableView } from "#/components/tenon/tenon-table/components/table-view/table-view.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/constants/tenon-table.constants.ts";
import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

// The shared list of the split TableView tests: its definition and rows, and a URL-synced offset
// list whose read each test fakes.

export const CONFIG = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string(), budget: z.number().nullable() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true } },
  defaultSort: "name",
});
export type Row = z.output<typeof CONFIG.item>;
export type Page = z.output<typeof CONFIG.offsetOutput>;
export type Input = z.output<typeof CONFIG.offsetInput>;
export const ENTRY: Row = { id: "a", name: "Entry", budget: 7 };
export const OTHER: Row = { id: "b", name: "Other", budget: 9 };
export const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Row>();

// The pagination cases fake only the transport; each read answers with the page its test builds.
export const offsetRead = vi.fn<(input: Input) => Promise<Page>>();
export const OFFSET_BINDING = defineTableConfig(CONFIG, {
  queryOptions: (input) => {
    const normalized = CONFIG.offsetInput.parse(input);
    return {
      queryKey: ["paged", normalized],
      queryFn: () => offsetRead(normalized),
      staleTime: Infinity,
    };
  },
});
export const NAME_COLUMNS = HELPER.columns([HELPER.accessor("name", { header: "Name" })]);

export function OffsetList() {
  const table = useTableSearch(OFFSET_BINDING);
  return <TableView table={table} columns={NAME_COLUMNS} label="Paged" height="auto" />;
}

// A URL-synced list starts at the search its address names.
export async function mountList(List: () => ReactNode, href: string) {
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  onTestFinished(() => queryClient.clear());
  const router = createRouter({
    routeTree: createRootRoute({ component: List }),
    history: createMemoryHistory({ initialEntries: [href] }),
  });
  await router.load();
  await render(
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

// An offset page of a list holding `total` rows, at the position and size the read asked for.
export function offsetPage(input: Input, total: number): Page {
  return {
    items: [ENTRY, OTHER],
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      pageCount: Math.ceil(total / input.pageSize),
      hasNextPage: input.page * input.pageSize < total,
      hasPreviousPage: input.page > 1,
    },
  };
}
