import NiceModal from "@ebay/nice-modal-react";
import { keepPreviousData, onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, QueryFunctionContext, UseQueryOptions } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import type { TableConfig } from "#/components/tenon/tenon-table/types/table-config.types.ts";
import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

// The public TenonTable tests (columns, resizing, headers, settings, loading, filters and toolbar)
// share this list definition, route and card mount.
export const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    priority: z.number(),
    code: z.enum(["", "all"]),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    priority: { valueType: VALUE_TYPES.NUMBER, search: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    rank: { valueType: VALUE_TYPES.NUMBER, search: true, sort: true },
    code: { valueType: VALUE_TYPES.ENUM, search: true },
  },
  defaultSort: "title",
  defaultPageSize: 50,
});
export type Input = z.output<typeof DEFINITION.offsetInput>;
export type Page = z.output<typeof DEFINITION.offsetOutput>;
export type Controller = TableSearchController<TableConfig<typeof DEFINITION, "offset">>;
type Key = readonly ["card-records", Input];
export type Query = Controller["query"];
type Props = TenonTableProps<typeof DEFINITION>;

export const ENUM_OPTIONS = {
  queued: { label: "common:lists.loading" },
  ready: { label: "common:actions.done" },
} satisfies EnumOptions<"queued" | "ready">;
export const COLUMN_HELPER = createColumnHelper<
  typeof TENON_TABLE_FEATURES,
  Page["items"][number]
>();
export const COLUMNS = COLUMN_HELPER.columns([
  COLUMN_HELPER.accessor("title", { header: "Record title" }),
  COLUMN_HELPER.accessor("status", {
    header: "Status",
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  }),
]);
const FILTER_LABELS = {
  status: { label: "Fallback status", options: [{ value: "ready", label: "Fallback ready" }] },
  enabled: "Enabled",
  rank: {
    label: "Rank",
    options: [
      { value: 0, label: "Zero" },
      { value: 7, label: "Seven" },
    ],
  },
  code: {
    label: "Code",
    options: [
      { value: "", label: "Empty code" },
      { value: "all", label: "Literal all" },
    ],
  },
} satisfies Props["filterLabels"];
export const PAGE: Page = {
  items: [
    {
      id: "one",
      title: "First record",
      status: "ready",
      enabled: false,
      rank: 0,
      priority: 3,
      code: "",
    },
  ],
  pagination: {
    page: 1,
    pageSize: 50,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
export const EMPTY_PAGE: Page = {
  ...PAGE,
  items: [],
  pagination: { ...PAGE.pagination, total: 0, pageCount: 0 },
};

let cache: ReturnType<typeof createQueryClient> | undefined;

// Call from `beforeEach`: the old `matchMedia → true` stub answered the desktop queries with a match.
export async function setUpCard() {
  await page.viewport(1280, 900);
}
// Call from `afterEach`: the Query cache, online state and stored settings outlive the rendered tree.
export function cleanupCard() {
  cache?.clear();
  cache = undefined;
  onlineManager.setOnline(true);
  localStorage.clear();
}

// The card's scrollport is the table's parent; its content width is what the table measures.
export function scrollport() {
  const element = document.querySelector<HTMLElement>('[data-slot="table-container"]');
  if (!element) {
    throw new Error("Expected the table scrollport");
  }
  return element;
}
export function table() {
  const element = scrollport().querySelector("table");
  if (!element) {
    throw new Error("Expected the table");
  }
  return element;
}

// The mounted consumer uses the public card, real controller and options factory together.
// `width` sizes the card's frame so the table's scrollport content is exactly that many pixels.
export async function mountCard({
  search = {},
  memory = false,
  toolbar,
  response,
  empty,
  columns = COLUMNS,
  settings,
  enableColumnResizing,
  loadingDelayMs,
  width,
}: {
  search?: Record<string, unknown>;
  memory?: boolean;
  toolbar?: Props["toolbar"];
  response?: Promise<Page>;
  empty?: Props["empty"];
  columns?: Props["columns"];
  settings?: Props["settings"];
  enableColumnResizing?: Props["enableColumnResizing"];
  loadingDelayMs?: Props["loadingDelayMs"];
  width?: number;
} = {}) {
  const request = vi
    .fn<(input: Input, context: QueryFunctionContext<Key>) => Promise<Page>>()
    .mockReturnValue(response ?? Promise.resolve(PAGE));
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const i18n = createI18n();
  // A module-shaped factory owns normalization and canonical cache keys.
  function options(
    input: z.input<typeof DEFINITION.offsetInput>,
  ): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } {
    const normalized = DEFINITION.offsetInput.parse(input);
    return {
      queryKey: ["card-records", normalized],
      queryFn: (context) => request(normalized, context),
      placeholderData: keepPreviousData,
      staleTime: 1_000,
    };
  }
  const binding = defineTableConfig(DEFINITION, { queryOptions: options });
  let current:
    | { table: Controller; query: Query; actions: ReturnType<typeof useTableActions> }
    | undefined;
  let resizeFrame: (next: number) => void = () => {
    throw new Error("Expected mounted card frame");
  };
  // Capture the committed real consumer without threading fixture state into production props.
  function PageView() {
    const table = useTableSearch(binding, { syncToUrl: !memory });
    const { query } = table;
    const actions = useTableActions({ query });
    useEffect(() => {
      current = { table, query, actions };
    }, [table, query, actions]);
    return (
      <TenonTable
        table={table}
        columns={columns}
        actions={actions}
        label="Records"
        filterLabels={FILTER_LABELS}
        toolbar={toolbar}
        empty={empty}
        settings={settings}
        enableColumnResizing={enableColumnResizing}
        loadingDelayMs={loadingDelayMs}
      />
    );
  }
  // The frame stands in for the page column a list lives in; only its width is set. It takes the
  // page as children, so a width change re-renders the frame alone, as a parent layout would.
  function Frame({ children }: { children: ReactNode }) {
    const [frameWidth, setFrameWidth] = useState(width === undefined ? undefined : width + INSET);
    useEffect(() => {
      resizeFrame = (next) => setFrameWidth(next + INSET);
    }, []);
    return (
      <div data-testid="card-frame" style={{ width: frameWidth }}>
        {children}
      </div>
    );
  }
  const rootRoute = createRootRoute();
  const listRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "records",
    validateSearch: binding.searchSchema,
    component: () => (
      <Frame>
        <PageView />
      </Frame>
    ),
  });
  const history = createMemoryHistory({
    initialEntries: [`/records${defaultStringifySearch(search)}#details`],
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([listRoute]),
    history,
    scrollRestoration: false,
  });
  const navigate = vi.spyOn(router, "navigate");
  await router.load();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <NiceModal.Provider>
          <RouterProvider router={router} />
        </NiceModal.Provider>
      </QueryClientProvider>
    </I18nextProvider>,
  );
  await expect.poll(() => current).toBeDefined();
  if (width !== undefined) {
    await expect.poll(() => scrollport().clientWidth).toBe(width);
  }
  // Assertions require a committed consumer instead of silently reading an absent mount.
  function result() {
    if (!current) {
      throw new Error("Expected mounted card");
    }
    return current;
  }
  // Resize the page column; the scrollport's own ResizeObserver reports the new width.
  async function setWidth(next: number) {
    resizeFrame(next);
    await expect.poll(() => scrollport().clientWidth).toBe(next);
  }
  return {
    screen,
    request,
    queryClient,
    options,
    router,
    history,
    navigate,
    result,
    container: screen.container,
    i18n,
    setWidth,
  };
}
// The card's border around its scrollport, measured once in Chromium; `mountCard` fails if it changes.
const INSET = 2;

export const card = page.getByRole("region", { name: "Records" });
export const filtersToggle = page.getByRole("button", { name: /^Filters/ });
export const filtersPanel = page.getByRole("region", { name: "Filters" });
export function resizeHandle(name: string) {
  return page.getByRole("separator", { name: `Resize ${name}`, exact: true });
}

export async function openFilters() {
  await userEvent.click(filtersToggle);
  await expect.element(filtersPanel).toBeVisible();
}
// Use the real mode tabs so existing builder regressions continue to exercise RQB.
export async function clickFilterTab(label: "Condition builder" | "Normal filters") {
  await userEvent.click(page.getByRole("tab", { name: label, exact: true }));
  await expect
    .element(page.getByRole("tab", { name: label, exact: true }))
    .toHaveAttribute("aria-selected", "true");
  if (label === "Condition builder") {
    await expect.element(page.getByRole("button", { name: "Add rule" }).first()).toBeVisible();
  }
}
// Operate the shipped Base UI select and its portalled options with the pointer.
export async function selectOption(trigger: Locator, valueLabel: string) {
  await userEvent.click(trigger);
  await userEvent.click(page.getByRole("option", { name: valueLabel, exact: true }));
  // A multiple select stays open after a choice; a single one has already closed.
  if (page.getByRole("listbox").query()) {
    await userEvent.keyboard("{Escape}");
  }
  await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
}
// Column filters retain native menu keyboard/selection semantics rather than a second state model.
export async function selectColumnOption(label: string, valueLabel: string) {
  await userEvent.click(page.getByRole("button", { name: new RegExp(`^Filter ${label}`) }));
  const menu = page.getByRole("menu");
  await userEvent.click(
    menu
      .getByRole("menuitemcheckbox", { name: valueLabel, exact: true })
      .or(menu.getByRole("menuitem", { name: valueLabel, exact: true })),
  );
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
}

// CDP takes page coordinates, so the test frame's offset and scale are added to a frame point.
function framePoint(x: number, y: number) {
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  return { x: (frame?.left ?? 0) + x * scale, y: (frame?.top ?? 0) + y * scale };
}
// The centre of a control in frame coordinates.
export function centre(locator: Locator | Element) {
  const element = locator instanceof Element ? locator : locator.element();
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}
// A real mouse, driven step by step so a test can act between press, moves and release.
export async function mouse(
  type: "mousePressed" | "mouseMoved" | "mouseReleased",
  x: number,
  y: number,
  clickCount = 1,
) {
  await cdp().send("Input.dispatchMouseEvent", {
    type,
    ...framePoint(x, y),
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: type === "mouseMoved" ? 0 : clickCount,
  });
}
// A real finger through Chromium's touch emulation; an empty point list ends or cancels it.
export async function touch(
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  point?: { x: number; y: number },
) {
  const session = cdp();
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await session.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: point ? [framePoint(point.x, point.y)] : [],
  });
}
export async function stopTouchEmulation() {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
}
// Drag a resize handle by `dx` pixels with a real mouse, releasing after `beforeRelease` runs.
export async function dragHandle(
  handle: Locator,
  dx: number,
  { release = dx, beforeRelease }: { release?: number; beforeRelease?: () => Promise<void> } = {},
) {
  const start = centre(handle);
  await mouse("mousePressed", start.x, start.y);
  if (dx !== 0) {
    await mouse("mouseMoved", start.x + dx, start.y);
  }
  await beforeRelease?.();
  await mouse("mouseReleased", start.x + release, start.y);
}
