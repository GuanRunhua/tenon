import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, UseQueryOptions } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { TableView } from "#/components/tenon/tenon-table/components/table-view/table-view.tsx";
import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

// The TenonTable tool tests (toolbar and fullscreen) share this app frame, route and list.
export const CHOICES = ["own", "toString", "__proto__", "constructor"] as const;
export const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    state: z.enum(CHOICES),
    phase: z.enum(CHOICES),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true },
    state: { valueType: VALUE_TYPES.ENUM, search: true },
    phase: { valueType: VALUE_TYPES.ENUM, search: true },
  },
  defaultSort: "name",
});
type Input = z.output<typeof DEFINITION.offsetInput>;
export type Page = z.output<typeof DEFINITION.offsetOutput>;
type Key = readonly ["tool-rows", Input];
type Toolbar = TenonTableProps<typeof DEFINITION>["toolbar"];
const PAGE: Page = {
  items: [{ id: "one", name: "Tool record", state: "toString", phase: "constructor" }],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
const OPTIONS = { own: { label: "common:actions.done" } } satisfies EnumOptions<string>;
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name", meta: { defaultPin: "start" } }),
  HELPER.accessor((row): string => row.state, {
    id: "state",
    header: "State",
    meta: { valueType: { type: "enum", options: OPTIONS } },
  }),
  HELPER.accessor((row): string => row.phase, {
    id: "phase",
    header: "Phase",
    meta: { valueType: { type: "enum", options: OPTIONS } },
  }),
]);
// Page scroll for the scroll-restoration cases: `main` scrolls, or the layout owner around it does too.
// The list starts below a spacer so the scrolled page still shows its toolbar; a pointer press
// would otherwise scroll the page to reveal the control. Scroll anchoring stays off, so only the
// code under test moves an owner.
const SCROLL_STYLES = {
  main: { frame: {}, main: { height: "600px", overflow: "auto", overflowAnchor: "none" } },
  layout: {
    frame: { height: "300px", overflow: "auto", overflowAnchor: "none" },
    main: { height: "600px", overflow: "auto", overflowAnchor: "none" },
  },
} satisfies Record<string, { frame: CSSProperties; main: CSSProperties }>;

let cache: ReturnType<typeof createQueryClient> | undefined;

// Call from `afterEach`: the Query cache outlives the rendered tree.
export function cleanupTools() {
  cache?.clear();
  cache = undefined;
  localStorage.clear();
}

// Real route/account/query ownership covers tools without passing ambient state through production props.
// TableView is TenonTable's renderer; `locked` is its D-521 column-preference lock.
export async function renderTools({
  memory = false,
  toolbar,
  settings,
  height,
  scroll,
  locked = false,
}: {
  memory?: boolean;
  toolbar?: Toolbar;
  settings?: TenonTableProps<typeof DEFINITION>["settings"];
  height?: TenonTableProps<typeof DEFINITION>["height"];
  scroll?: keyof typeof SCROLL_STYLES;
  locked?: boolean;
} = {}) {
  // Browser Mode runs a worker's test files in one page, so the origin's storage holds what earlier
  // files left there, such as the appearance cache; start each test without it.
  localStorage.clear();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const request = vi.fn<(input: Input) => Promise<Page>>().mockImplementation(async (input) => ({
    ...PAGE,
    pagination: { ...PAGE.pagination, pageSize: input.pageSize },
  }));
  function options(
    input: z.input<typeof DEFINITION.offsetInput>,
  ): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } {
    const normalized = DEFINITION.offsetInput.parse(input);
    return {
      queryKey: ["tool-rows", normalized],
      queryFn: () => request(normalized),
      placeholderData: keepPreviousData,
      staleTime: 1_000,
    };
  }
  const binding = defineTableConfig(DEFINITION, { queryOptions: options });
  const i18n = createI18n();
  let updateToolbar: (next: Toolbar) => void = () => {
    throw new Error("Expected mounted toolbar owner");
  };
  let current:
    | {
        table: TableSearchController<typeof binding>;
        query: TableSearchController<typeof binding>["query"];
      }
    | undefined;
  function PageView() {
    const [viewToolbar, setViewToolbar] = useState(toolbar);
    const table = useTableSearch(binding, { syncToUrl: !memory });
    const { query } = table;
    useEffect(() => {
      updateToolbar = setViewToolbar;
    }, []);
    useEffect(() => {
      current = { table, query };
    }, [table, query]);
    return (
      <TableView
        table={table}
        columns={COLUMNS}
        label="Tool rows"
        toolbar={viewToolbar}
        settings={settings}
        height={height}
        filterLabels={{
          state: {
            options: [
              { value: "own", label: "Wrong own" },
              { value: "toString", label: "Explicit string" },
              { value: "constructor", label: "Explicit constructor" },
            ],
          },
          phase: { options: [{ value: "toString", label: "Advanced string" }] },
        }}
        columnPreferenceChangesDisabled={locked}
      />
    );
  }
  const styles = scroll ? SCROLL_STYLES[scroll] : undefined;
  const base = createRootRoute({
    component: () => (
      <div style={styles?.frame}>
        <aside>
          <button id="outside" type="button">
            Outside
          </button>
        </aside>
        <main id={MAIN_CONTENT_ID} style={styles?.main}>
          <h1>Page heading</h1>
          {styles && <div style={{ height: "200px" }} />}
          <Outlet />
          {/* Room to scroll the page owner past the list. */}
          {styles && <div style={{ height: "2000px" }} />}
        </main>
      </div>
    ),
  });
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: { id: "tool-owner" } }),
    component: Outlet,
  });
  const route = createRoute({
    getParentRoute: () => app,
    path: "tools",
    validateSearch: binding.searchSchema,
    component: PageView,
  });
  const other = createRoute({
    getParentRoute: () => app,
    path: "system/users",
    component: () => <p>Other page</p>,
  });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([route, other])]),
    history: createMemoryHistory({
      // A chosen page size keeps this one-page list's pagination bar, where fullscreen focus ends.
      initialEntries: [
        `/tools${defaultStringifySearch({ q: "record", pageSize: 50, foreign: "kept" })}`,
      ],
    }),
  });
  await router.load();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.poll(() => current?.query.isSuccess).toBe(true);
  await expect.element(page.getByText("Tool record", { exact: true })).toBeVisible();
  function result() {
    if (!current) {
      throw new Error("Expected mounted tools");
    }
    return current;
  }
  const main = document.getElementById(MAIN_CONTENT_ID);
  const aside = page.getByRole("complementary").element();
  if (!main) {
    throw new Error("Expected the app layout");
  }
  return {
    screen,
    router,
    i18n,
    request,
    queryClient,
    result,
    main,
    aside,
    updateToolbar: (next: Toolbar) => updateToolbar(next),
  };
}
