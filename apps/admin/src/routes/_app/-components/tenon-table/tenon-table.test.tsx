// @vitest-environment jsdom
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
import type { AccessorKeyColumnDef } from "@tanstack/react-table";
import { act, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { Toaster, toast } from "#/components/ui/toast.tsx";
import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { RowActionsMenu } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import { useTableRowState } from "#/routes/_app/-hooks/use-table-actions-context.ts";
import { useTableActions } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { TableSearchController } from "#/routes/_app/-hooks/use-table-search.ts";
import { useTableSearch } from "#/routes/_app/-hooks/use-table-search.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { createTableColumns, TenonTable } from "./tenon-table.tsx";
import type {
  EnumOptions,
  TenonTableProps,
  TenonTableSettings,
  TENON_TABLE_FEATURES,
} from "./tenon-table.tsx";

const DEFINITION = createSearchConfig({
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
type Input = z.output<typeof DEFINITION.offsetInput>;
type Page = z.output<typeof DEFINITION.offsetOutput>;
type Controller = TableSearchController<typeof DEFINITION>;
type Key = readonly ["card-records", Input];
type Query = ReturnType<
  typeof usePaginatedQuery<z.input<typeof DEFINITION.offsetInput>, Page, Error, Key>
>;
const ENUM_OPTIONS = {
  queued: { label: "common:lists.loading" },
  ready: { label: "common:actions.done" },
} satisfies EnumOptions<"queued" | "ready">;
const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
const COLUMNS = COLUMN_HELPER.columns([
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
} satisfies TenonTableProps<typeof DEFINITION>["filterLabels"];
const PAGE: Page = {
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
let root: Root | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
beforeAll(async () => {
  await import("./components/advanced-filter/components/condition-builder/condition-builder.tsx");
});
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  onlineManager.setOnline(true);
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Observe committed Router and Query state without changing their notification scheduling.
async function waitForCard(assertion: () => void) {
  await vi.waitFor(() => {
    act(() => {});
    assertion();
  });
}
// The mounted consumer uses the public card, real controller and options factory together.
async function mountCard({
  search = {},
  memory = false,
  strict = false,
  toolbar,
  response,
  empty,
  columns = COLUMNS,
  settings,
  enableColumnResizing,
  withToasts = false,
}: {
  search?: Record<string, unknown>;
  memory?: boolean;
  strict?: boolean;
  toolbar?: TenonTableProps<typeof DEFINITION>["toolbar"];
  response?: Promise<Page>;
  empty?: TenonTableProps<typeof DEFINITION>["empty"];
  columns?: TenonTableProps<typeof DEFINITION>["columns"];
  settings?: TenonTableProps<typeof DEFINITION>["settings"];
  enableColumnResizing?: TenonTableProps<typeof DEFINITION>["enableColumnResizing"];
  withToasts?: boolean;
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
    } satisfies UseQueryOptions<Page, TenonCommunicationException, Page, Key>;
  }
  let current:
    | { table: Controller; query: Query; actions: ReturnType<typeof useTableActions> }
    | undefined;
  const committed = Promise.withResolvers<void>();
  // Capture the committed real consumer without threading fixture state into production props.
  function PageView() {
    const table = useTableSearch(DEFINITION, { syncToUrl: !memory });
    const query = usePaginatedQuery(options, table.input);
    const actions = useTableActions({ query });
    useEffect(() => {
      current = { table, query, actions };
      committed.resolve();
    }, [table, query, actions]);
    return (
      <TenonTable
        table={table}
        query={query}
        columns={columns}
        actions={actions}
        label="Records"
        filterLabels={FILTER_LABELS}
        toolbar={toolbar}
        empty={empty}
        settings={settings}
        enableColumnResizing={enableColumnResizing}
      />
    );
  }
  const rootRoute = createRootRoute();
  const listRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "records",
    validateSearch: createListSearchSchema(DEFINITION),
    component: PageView,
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const content = (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <NiceModal.Provider>
          {withToasts ? (
            <Toaster>
              <RouterProvider router={router} />
            </Toaster>
          ) : (
            <RouterProvider router={router} />
          )}
        </NiceModal.Provider>
      </QueryClientProvider>
    </I18nextProvider>
  );
  await act(async () => root?.render(strict ? <StrictMode>{content}</StrictMode> : content));
  await committed.promise;
  // Assertions require a committed consumer instead of silently reading an absent mount.
  function result() {
    if (!current) {
      throw new Error("Expected mounted card");
    }
    return current;
  }
  return { request, queryClient, options, router, history, navigate, result, container, i18n };
}

it("applies visibility/order/pins while declared filters and sorted hidden columns retain state", async () => {
  const fixture = await mountCard({
    search: { sort: "title" },
    settings: {
      value: {
        order: ["status", "title"],
        hidden: ["title"],
        pinning: { start: ["status"], end: [] },
      },
      onChange: () => {},
    },
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("Done"),
  );
  expect(fixture.container.querySelector("tbody")?.textContent).not.toContain("First record");
  expect(fixture.result().table.search.sort).toBe("title");
  expect(fixture.container.querySelector("thead th")?.textContent).toContain("Status");
  expect(fixture.container.querySelector<HTMLElement>("tbody td")?.style.position).toBe("sticky");
  const advanced = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Filters"]',
  );
  await act(async () => advanced?.click());
  await clickFilterTab(fixture.container, "Condition builder");
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[title="Add rule"]')?.click(),
  );
  expect(document.body.textContent).toContain("Record title");
});

it("merges trailing residual tracks into a fixed unpinned display area without saving widths", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.accessor("status", { header: "Status" }),
      COLUMN_HELPER.display({
        id: "row-tools",
        header: "Tools",
        size: 96,
        minSize: 96,
        maxSize: 96,
        enableResizing: false,
      }),
    ]),
    settings: {
      value: {
        sizes: { title: 300, status: 200 },
        resized: ["title", "status"],
        pinning: { start: [], end: [] },
      },
      onChange,
    },
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const table = fixture.container.querySelector("table");
  expect(table?.querySelectorAll("colgroup col")).toHaveLength(4);
  expect(table?.querySelectorAll("thead th")).toHaveLength(3);
  expect(table?.querySelectorAll("tbody td")).toHaveLength(3);
  expect(table?.querySelector("thead th:last-child")?.getAttribute("colspan")).toBe("2");
  expect(table?.querySelector("tbody td:last-child")?.getAttribute("colspan")).toBe("2");
  expect(table?.querySelector("[data-spacer]")).toBeNull();
  expect(
    [0, 1, 2].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["300px", "200px", "96px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("596px");
  expect(onChange).not.toHaveBeenCalled();
});

it.each([
  "end-pinned",
  "start-pinned",
  "middle",
  "hidden",
  "resizable-display",
  "data-only",
  "disabled-data",
  "fixed-data",
  "narrow",
  "exact",
] as const)("keeps the existing residual layout for %s columns", async (variant) => {
  let width = 1000;
  if (variant === "narrow") {
    width = 300;
  } else if (variant === "exact") {
    width = 596;
  }
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  const hasDisplay = !["data-only", "disabled-data", "fixed-data"].includes(variant);
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        enableResizing: variant !== "fixed-data",
      }),
      ...(hasDisplay
        ? [
            COLUMN_HELPER.display({
              id: "row-tools",
              header: "Tools",
              size: 96,
              minSize: 96,
              maxSize: 96,
              enableResizing: variant === "resizable-display",
            }),
          ]
        : []),
    ]),
    enableColumnResizing: variant !== "disabled-data",
    settings: {
      value: {
        sizes: { title: 300, status: 200 },
        resized: ["title", "status"],
        order: variant === "middle" ? ["title", "row-tools", "status"] : undefined,
        hidden: variant === "hidden" ? ["row-tools"] : [],
        pinning: {
          start: variant === "start-pinned" ? ["row-tools"] : [],
          end: variant === "end-pinned" ? ["row-tools"] : [],
        },
      },
      onChange,
    },
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const table = fixture.container.querySelector("table");
  const leaves = hasDisplay && variant !== "hidden" ? 3 : 2;
  const hasSpacer = variant !== "narrow" && variant !== "exact";
  expect(table?.querySelectorAll("colgroup col")).toHaveLength(leaves + (hasSpacer ? 1 : 0));
  expect(table?.querySelectorAll("tbody td")).toHaveLength(leaves + (hasSpacer ? 1 : 0));
  expect(table?.querySelectorAll("tbody [data-spacer]")).toHaveLength(hasSpacer ? 1 : 0);
  expect(
    Array.from(
      table?.querySelectorAll<HTMLTableCellElement>("tbody td") ?? [],
      (cell) => cell.colSpan,
    ),
  ).toStrictEqual(Array.from({ length: leaves + (hasSpacer ? 1 : 0) }, () => 1));
  expect(table?.style.getPropertyValue("--col-0-size")).toBe("300px");
  expect(table?.style.getPropertyValue("--col-1-size")).toBe("200px");
  expect(onChange).not.toHaveBeenCalled();
});

it.each([false, true])(
  "keeps grouped header/body residual spans consistent with empty=%s",
  async (empty) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
    const fixture = await mountCard({
      response: Promise.resolve(
        empty
          ? { ...PAGE, items: [], pagination: { ...PAGE.pagination, total: 0, pageCount: 0 } }
          : PAGE,
      ),
      columns: COLUMN_HELPER.columns([
        COLUMN_HELPER.group({
          id: "identity",
          header: "Identity",
          columns: COLUMN_HELPER.columns([
            COLUMN_HELPER.accessor("title", { header: "Record title" }),
            COLUMN_HELPER.accessor("status", { header: "Status" }),
            COLUMN_HELPER.display({
              id: "row-tools",
              header: "Tools",
              size: 96,
              minSize: 96,
              maxSize: 96,
              enableResizing: false,
            }),
          ]),
        }),
      ]),
      settings: {
        value: {
          sizes: { title: 300, status: 200 },
          resized: ["title", "status"],
          pinning: { start: [], end: [] },
        },
        onChange,
      },
    });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const table = fixture.container.querySelector("table");
    expect(table?.querySelectorAll("colgroup col")).toHaveLength(4);
    const headerRows = Array.from(table?.querySelectorAll("thead tr") ?? []);
    expect(headerRows).toHaveLength(2);
    expect(
      headerRows.map((row) =>
        Array.from(row.querySelectorAll<HTMLTableCellElement>("th")).reduce(
          (sum, header) => sum + header.colSpan,
          0,
        ),
      ),
    ).toStrictEqual([4, 4]);
    expect(table?.querySelector("[data-spacer]")).toBeNull();
    expect(table?.querySelector("tbody td:last-child")?.getAttribute("colspan")).toBe(
      empty ? "4" : "2",
    );
    expect(onChange).not.toHaveBeenCalled();
    const handle = table?.querySelector<HTMLElement>(
      '[role="separator"][aria-label="Resize Identity"]',
    );
    expect(handle).not.toBeNull();
    await act(async () =>
      handle?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
    );
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({
      title: 304,
      status: 204,
      "row-tools": 96,
    });
    expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual(["title", "status"]);
  },
);

it("renders native widths, persists resize only on release and supports keyboard/reset", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({ settings: { persistenceKey: "records", onChange } });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  expect(fixture.container.querySelector("table")?.className).toContain("table-fixed");
  expect(fixture.container.querySelectorAll("th[data-spacer]")).toHaveLength(0);
  const handle = fixture.container.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize Record title"]',
  );
  expect(handle).not.toBeNull();
  await act(async () =>
    handle?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("208");
  await act(async () =>
    handle?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", shiftKey: true, bubbles: true }),
    ),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("176");
  onChange.mockClear();
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 132, bubbles: true })),
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(fixture.container.querySelector("table")?.style.getPropertyValue("--col-0-size")).toBe(
    "208px",
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 132, bubbles: true })),
  );
  expect(onChange).toHaveBeenCalledOnce();
  await act(async () => handle?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  expect(handle?.getAttribute("aria-valuenow")).toBe("200");
});

it("uses rendered grown widths for native drag and keyboard without saving unrelated surplus", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({ settings: { persistenceKey: "grown-records", onChange } });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const table = fixture.container.querySelector("table");
  const handle = fixture.container.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize Record title"]',
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("428");
  expect(table?.style.getPropertyValue("--col-1-size")).toBe("372px");
  expect(onChange).not.toHaveBeenCalled();
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 132, bubbles: true })),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("460");
  expect(onChange).not.toHaveBeenCalled();
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 132, bubbles: true })),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("460");
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0]?.[0]?.sizes).toStrictEqual({ title: 460, status: 144 });
  expect(onChange.mock.calls[0]?.[0]?.resized).toStrictEqual(["title"]);
  await act(async () =>
    handle?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("452");
  onChange.mockClear();
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 116, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 100, bubbles: true })),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("452");
  expect(onChange).not.toHaveBeenCalled();
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 300, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 48, bubbles: true })),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("200");
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual(["title"]);
  await act(async () => handle?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  expect(handle?.getAttribute("aria-valuenow")).toBe("428");
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 200, status: 144 });
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual([]);
});

it("resizes a grown group once while honoring per-column flags and bounds", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    settings: { persistenceKey: "grouped-records", onChange },
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.group({
        id: "identity",
        header: "Identity",
        columns: COLUMN_HELPER.columns([
          COLUMN_HELPER.accessor("title", { header: "Record title", maxSize: 500 }),
          COLUMN_HELPER.accessor("status", {
            header: "Status",
            enableResizing: false,
            meta: { grow: false, valueType: { type: "enum", options: ENUM_OPTIONS } },
          }),
        ]),
      }),
    ]),
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const handle = fixture.container.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize Identity"]',
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("600");
  expect(
    fixture.container.querySelector('[role="separator"][aria-label="Resize Status"]'),
  ).toBeNull();
  expect(
    fixture.container.querySelector('th:last-child [data-column-divider="fixed"]'),
  ).not.toBeNull();
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 132, bubbles: true })),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("632");
  expect(onChange).not.toHaveBeenCalled();
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 132, bubbles: true })),
  );
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 488, status: 144 });
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual(["title"]);
  await act(async () =>
    handle?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }),
    ),
  );
  expect(handle?.getAttribute("aria-valuenow")).toBe("644");
  onChange.mockClear();
  await act(async () =>
    handle?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
  );
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => handle?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  expect(onChange).toHaveBeenCalledOnce();
  expect(handle?.getAttribute("aria-valuenow")).toBe("600");
});

it("keeps permanent inactive dividers when resizing is disabled and isolates header actions", async () => {
  const fixture = await mountCard({ enableColumnResizing: false });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  expect(fixture.container.querySelectorAll('[role="separator"]')).toHaveLength(0);
  expect(fixture.container.querySelectorAll('thead [data-column-divider="fixed"]')).toHaveLength(2);
  const title = fixture.container.querySelector<HTMLElement>("thead th");
  expect(title?.className).toContain("hover:bg-muted");
  expect(title?.className).toContain("focus-within:bg-muted");
  const sortControl = title?.querySelector('button[aria-label^="Sort"]');
  expect(sortControl?.classList.contains("active:not-aria-[haspopup]:translate-none")).toBe(true);
  expect(sortControl?.classList.contains("active:not-aria-[haspopup]:translate-y-px")).toBe(false);
  expect(fixture.container.querySelector("button button")).toBeNull();
  const quick = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label="Filter Record title"]',
  );
  expect(quick).not.toBeNull();
  await act(async () => quick?.click());
  expect(fixture.result().table.search.sort).toBeUndefined();
  await act(async () =>
    title?.querySelector<HTMLButtonElement>('button[aria-label^="Sort"]')?.click(),
  );
  expect(fixture.result().table.search.sort).toBe("title");
});

it("tracks Primary glyphs from the effective sort and applied field source while header/control surfaces stay neutral", async () => {
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      ...COLUMNS,
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
    ]),
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const title = fixture.container.querySelector<HTMLElement>('th[aria-sort="ascending"]');
  const rank = fixture.container
    .querySelector<HTMLButtonElement>('button[aria-label="Sort Rank ascending"]')
    ?.closest("th");
  if (!title || !rank) {
    throw new Error("Expected native sortable headers");
  }
  expect(title.classList.contains("bg-(--brand-soft)")).toBe(false);
  expect(
    title.querySelector('button[aria-label^="Sort"]')?.classList.contains("text-primary"),
  ).toBe(false);
  expect(
    title.querySelector('button[aria-label^="Sort"] svg')?.classList.contains("text-primary"),
  ).toBe(true);
  expect(
    title.querySelector("[data-header-filter] button")?.classList.contains("text-foreground"),
  ).toBe(true);
  const initialSort = title.querySelector<HTMLButtonElement>('button[aria-label^="Sort"]');
  if (!initialSort) {
    throw new Error("Expected the native sort control");
  }
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    initialSort.focus();
  });
  await waitForCard(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe(
      initialSort.getAttribute("aria-label"),
    ),
  );
  await act(async () =>
    rank.querySelector<HTMLButtonElement>('button[aria-label^="Sort"]')?.click(),
  );
  await waitForCard(() => expect(fixture.result().table.search.sort).toBe("rank"));
  expect(rank.getAttribute("aria-sort")).toBe("ascending");
  const ascendingSort = rank.querySelector<HTMLButtonElement>('button[aria-label^="Sort"]');
  await act(async () => ascendingSort?.focus());
  await waitForCard(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe(
      "Sort Rank descending",
    ),
  );
  expect(rank.classList.contains("bg-(--brand-soft)")).toBe(false);
  expect(
    rank.querySelector('button[aria-label^="Sort"] svg')?.classList.contains("text-primary"),
  ).toBe(true);
  expect(
    title.querySelector('button[aria-label^="Sort"] svg')?.classList.contains("text-primary"),
  ).toBe(false);
  expect(title.classList.contains("bg-(--brand-soft)")).toBe(false);
  await act(async () =>
    rank.querySelector<HTMLButtonElement>('button[aria-label^="Sort"]')?.click(),
  );
  await waitForCard(() => expect(fixture.result().table.search.sort).toBe("-rank"));
  expect(rank.getAttribute("aria-sort")).toBe("descending");
  const descendingSort = rank.querySelector<HTMLButtonElement>('button[aria-label^="Restore"]');
  await act(async () => {
    descendingSort?.blur();
    descendingSort?.focus();
  });
  await waitForCard(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe(
      "Restore default sorting for Rank",
    ),
  );
  await act(async () =>
    rank.querySelector<HTMLButtonElement>('button[aria-label^="Restore"]')?.click(),
  );
  await waitForCard(() => expect(fixture.result().table.search.sort).toBeUndefined());
  expect(title.getAttribute("aria-sort")).toBe("ascending");
  expect(title.classList.contains("bg-(--brand-soft)")).toBe(false);
  expect(
    title.querySelector('button[aria-label^="Sort"] svg')?.classList.contains("text-primary"),
  ).toBe(true);
  expect(rank.classList.contains("bg-(--brand-soft)")).toBe(false);
  await act(async () => fixture.result().table.setFilterValues({ status: ["ready"] }));
  await waitForCard(() =>
    expect(fixture.result().table.filterValues.status).toStrictEqual(["ready"]),
  );
  expect(
    fixture.container
      .querySelector('button[aria-label="Filter Status: Done"] svg')
      ?.classList.contains("text-primary"),
  ).toBe(true);
  await act(async () => fixture.result().table.setFilterValues({}));
  await waitForCard(() => expect(fixture.result().table.filterValues.status).toBeUndefined());
  expect(
    fixture.container
      .querySelector('button[aria-label="Filter Status"]')
      ?.classList.contains("text-foreground"),
  ).toBe(true);
  await act(async () =>
    fixture.result().table.setFilter({
      combinator: "and",
      rules: [{ field: "status", operator: "=", value: "ready" }],
    }),
  );
  await waitForCard(() => expect(fixture.result().table.search.filter).toBeDefined());
  expect(
    title.querySelector("[data-header-filter] button svg")?.classList.contains("text-primary"),
  ).toBe(true);
  expect(
    title.querySelector("[data-header-filter] button")?.classList.contains("text-primary"),
  ).toBe(false);
  await act(async () =>
    title.querySelector<HTMLButtonElement>("[data-header-filter] button")?.click(),
  );
  const advanced = fixture.container.querySelector('button[aria-label^="Filters"]');
  expect(advanced?.getAttribute("aria-expanded")).toBe("true");
  expect(advanced?.querySelector("svg")?.classList.contains("text-primary")).toBe(true);
  expect(advanced?.classList.contains("bg-secondary")).toBe(false);
});

it("keeps a disabled quick-filter hit area separate from sorting while a panel draft is dirty", async () => {
  const fixture = await mountCard();
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  const input = fixture.container.querySelector('input[type="number"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected normal numeric field");
  }
  const appliedSearch = fixture.result().table.search;
  await act(async () => typeInput(input, "7"));
  const quick = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Filter Record title"]',
  );
  expect(quick?.disabled).toBe(true);
  const region = quick?.closest<HTMLElement>("[data-header-filter]");
  expect(region).not.toBeNull();
  expect(region?.className).toContain("z-10");
  await act(async () => region?.click());
  expect(fixture.result().table.search.sort).toBeUndefined();
  expect(fixture.result().table.search).toStrictEqual(appliedSearch);
  expect(fixture.request).toHaveBeenCalledOnce();
});

it("updates viewport-only growth without persisting preferences or rendering body cells", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  let resizeViewport: ((width: number) => void) | undefined;
  class ViewportObserver implements ResizeObserver {
    callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe(target: Element) {
      if (target.getAttribute("data-slot") === "table-container") {
        resizeViewport = (width) =>
          this.callback(
            [
              {
                target,
                contentRect: new DOMRect(0, 0, width, 0),
                borderBoxSize: [],
                contentBoxSize: [],
                devicePixelContentBoxSize: [],
              },
            ],
            this,
          );
      }
    }
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", ViewportObserver);
  let cellRenders = 0;
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    settings: { persistenceKey: "viewport-records", onChange },
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", {
        header: "Record title",
        cell: (context) => {
          cellRenders += 1;
          return context.getValue();
        },
      }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
      }),
    ]),
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const baselineRenders = cellRenders;
  const table = fixture.container.querySelector("table");
  expect(table?.style.getPropertyValue("--col-0-size")).toBe("428px");
  await act(async () => resizeViewport?.(1000));
  expect(table?.style.getPropertyValue("--col-0-size")).toBe("528px");
  expect(cellRenders).toBe(baselineRenders);
  const handle = fixture.container.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize Record title"]',
  );
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 100, bubbles: true })),
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(cellRenders).toBe(baselineRenders);
});

it("preserves legacy changed widths while complete default size maps still grow", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  const fixture = await mountCard({
    settings: { value: { sizes: { title: 300, status: 144 } }, onChange: () => {} },
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  expect(fixture.container.querySelector("table")?.style.getPropertyValue("--col-0-size")).toBe(
    "300px",
  );
  expect(fixture.container.querySelector("table")?.style.getPropertyValue("--col-1-size")).toBe(
    "500px",
  );
});

it("does not save native rounding from a stationary press on fractional grown widths", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(801);
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({
    settings: { persistenceKey: "fractional-records", onChange },
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title", meta: { grow: 2 } }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
      }),
    ]),
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const handle = fixture.container.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize Record title"]',
  );
  expect(Number(handle?.getAttribute("aria-valuenow"))).toBeCloseTo(504.6666667);
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 100, bubbles: true })),
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(Number(handle?.getAttribute("aria-valuenow"))).toBeCloseTo(504.6666667);
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 116, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 100, bubbles: true })),
  );
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.lastCall?.[0]?.sizes?.title).toBeCloseTo(504.6666667);
  expect(onChange.mock.lastCall?.[0]?.resized).toStrictEqual(["title"]);
  onChange.mockClear();
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 116, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 100, bubbles: true })),
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(Number(handle?.getAttribute("aria-valuenow"))).toBeCloseTo(504.6666667);
});

it("uses native touch move/cancel and keeps sort separate from the resize gesture", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({ settings: { persistenceKey: "touch-records", onChange } });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const handle = fixture.container.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize Record title"]',
  );
  if (!handle) {
    throw new Error("Expected native resize handle");
  }
  // Seed the native event coordinates consumed by Table's own touch listeners.
  function dispatchTouch(target: EventTarget, type: string, clientX?: number) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: clientX === undefined ? [] : [{ clientX }] });
    target.dispatchEvent(event);
  }
  await act(async () => dispatchTouch(handle, "touchstart", 100));
  await act(async () => dispatchTouch(document, "touchmove", 116));
  expect(handle.getAttribute("aria-valuenow")).toBe("444");
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => dispatchTouch(document, "touchcancel"));
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.lastCall?.[0]?.sizes).toStrictEqual({ title: 444, status: 144 });
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("anchors split group headers to rendered leaf pins and leaves their widths fixed", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.group({
        id: "identity",
        header: "Identity",
        columns: COLUMN_HELPER.columns([
          COLUMN_HELPER.accessor("title", {
            header: "Record title",
            meta: { defaultPin: "start" },
          }),
          COLUMN_HELPER.accessor("status", {
            header: "Status",
            meta: { defaultPin: "end", valueType: { type: "enum", options: ENUM_OPTIONS } },
          }),
        ]),
      }),
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
      COLUMN_HELPER.display({
        id: "actions",
        header: "Actions",
        size: 64,
        minSize: 64,
        maxSize: 64,
        enableResizing: false,
        meta: { defaultPin: "end" },
      }),
    ]),
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const table = fixture.container.querySelector("table");
  expect(
    [0, 1, 2, 3].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["200px", "144px", "392px", "64px"]);
  expect(table?.style.getPropertyValue("--col-1-end")).toBe("64px");
  const identityHeaders = [
    ...fixture.container.querySelectorAll<HTMLElement>("thead tr:first-child th"),
  ].filter((header) => header.textContent === "Identity");
  expect(identityHeaders).toHaveLength(2);
  expect(identityHeaders[0]?.style.insetInlineStart).toBe("var(--col-0-start)");
  expect(identityHeaders[1]?.style.insetInlineEnd).toBe("var(--col-1-end)");
  expect(fixture.container.querySelector("th[data-spacer]")).toBeNull();
});

it.each([false, { tools: { settings: false } }] as const)(
  "hides the settings trigger with toolbar %s",
  async (toolbar) => {
    const fixture = await mountCard({ toolbar });
    await waitForCard(() => expect(fixture.container.querySelector("table")).not.toBeNull());
    expect(fixture.container.querySelector('button[aria-label="Settings"]')).toBeNull();
  },
);

it("owns the settings tool and applies visibility only after Save", async () => {
  const fixture = await mountCard();
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const trigger = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label="Settings"]',
  );
  expect(trigger).not.toBeNull();
  await act(async () => trigger?.click());
  await act(async () =>
    document.querySelector<HTMLElement>('[data-column-id="title"] [role="checkbox"]')?.click(),
  );
  expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record");
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Save")
      ?.click(),
  );
  expect(fixture.container.querySelector("tbody")?.textContent).not.toContain("First record");
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("reorders visible cells through panel moves and places the spacer before an end pin", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title", meta: { grow: false } }),
      COLUMN_HELPER.accessor("status", {
        header: "Status",
        meta: { grow: false, valueType: { type: "enum", options: ENUM_OPTIONS } },
      }),
    ]),
  });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')?.click(),
  );
  // Use the same native menu boundary as a pointer or touch user.
  async function select(id: string, text: string) {
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>(`[data-column-id="${id}"] button[aria-haspopup="menu"]`)
        ?.click(),
    );
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === text,
    );
    expect(item).toBeDefined();
    await act(async () => item?.click());
    await waitForCard(() => expect(document.querySelector('[role="menu"]')).toBeNull());
  }
  await select("status", "Move up");
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Save")
      ?.click(),
  );
  expect(
    [...fixture.container.querySelectorAll("tbody td")].map((cell) => cell.textContent),
  ).toStrictEqual(["Done", "First record", ""]);
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')?.click(),
  );
  await select("title", "Pin right");
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Save")
      ?.click(),
  );
  const cells = [...fixture.container.querySelectorAll<HTMLElement>("tbody td")];
  expect(cells.map((cell) => cell.textContent)).toStrictEqual(["Done", "", "First record"]);
  expect(cells[1]?.hasAttribute("data-spacer")).toBe(true);
  expect(cells[2]?.style.position).toBe("sticky");
});

it("corrects page 99 with one read, preserves foreign URL values and reuses seeded data", async () => {
  const fixture = await mountCard({ search: { page: 99, foreign: "kept" } });
  await waitForCard(() =>
    expect(fixture.router.state.location.search).toEqual({ foreign: "kept" }),
  );
  expect(fixture.request).toHaveBeenCalledOnce();
  expect(fixture.result().query.isFetchedAfterMount).toBe(false);
  expect(fixture.container.textContent).toContain("First record");
  expect(fixture.router.state.location.hash).toBe("details");
  expect(fixture.navigate).toHaveBeenCalledWith(expect.objectContaining({ replace: true }));
});

it("keeps first-load pending distinct from an empty response", async () => {
  const pending = Promise.withResolvers<Page>();
  const fixture = await mountCard({ response: pending.promise });
  expect(fixture.result().query.isPending).toBe(true);
  expect(fixture.container.querySelector('th button[aria-label="Filter Status"]')).not.toBeNull();
  expect(fixture.container.textContent).not.toContain("Total:");
  expect(fixture.container.textContent).not.toContain("No records yet");
  expect(fixture.container.textContent).toContain("Loading");
  expect(fixture.container.querySelectorAll('tbody [data-slot="skeleton"]')).toHaveLength(10);
  expect(fixture.container.querySelectorAll("tbody tr")).toHaveLength(5);
  expect(fixture.container.querySelector("tbody")?.getAttribute("aria-hidden")).toBe("true");
  expect(fixture.container.querySelector("[data-row-action-id]")).toBeNull();
  await act(async () =>
    pending.resolve({
      ...PAGE,
      items: [],
      pagination: { ...PAGE.pagination, total: 0, pageCount: 0 },
    }),
  );
  await waitForCard(() => expect(fixture.container.textContent).toContain("No records yet"));
  expect(fixture.container.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(fixture.container.querySelector('[data-slot="table-progress"]')).toBeNull();
});

it("retains first-load skeleton and status while the native Query request is paused", async () => {
  onlineManager.setOnline(false);
  const pending = Promise.withResolvers<Page>();
  const fixture = await mountCard({ response: pending.promise });
  expect(fixture.result().query.isPending).toBe(true);
  expect(fixture.result().query.isFetching).toBe(false);
  expect(fixture.result().query.fetchStatus).toBe("paused");
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(10);
  const group = fixture.container.querySelector('[role="group"][aria-label="Records"]');
  expect(group?.getAttribute("aria-busy")).toBe("true");
  expect(group?.querySelector("output")?.textContent).toContain("Loading");
  expect(fixture.container.querySelector('[data-slot="table-progress"]')).toBeNull();
  await act(async () => onlineManager.setOnline(true));
  await waitForCard(() => expect(fixture.request).toHaveBeenCalledOnce());
  await act(async () => pending.reject(new TenonCommunicationException("network")));
  await waitForCard(() => expect(fixture.result().query.isError).toBe(true));
  expect(fixture.container.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(fixture.container.querySelector('[role="alert"]')).not.toBeNull();
  expect(fixture.container.textContent).not.toContain("No records yet");
});

it.each([true, false])(
  "shows pending instead of empty copy across a zero-row address change (filtered=%s)",
  async (filtered) => {
    const emptyPage = {
      ...PAGE,
      items: [],
      pagination: { ...PAGE.pagination, total: 0, pageCount: 0 },
    };
    const fixture = await mountCard({
      search: filtered ? { status: "queued" } : {},
      response: Promise.resolve(emptyPage),
    });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    expect(fixture.container.textContent).toContain(
      filtered ? "No matching results" : "No records yet",
    );
    const pending = Promise.withResolvers<Page>();
    fixture.request.mockReturnValueOnce(pending.promise);
    await act(async () => {
      if (filtered) {
        const clear = [...fixture.container.querySelectorAll("button")].find(
          (button) => button.textContent === "Clear filters",
        );
        if (!clear) {
          throw new Error("Expected filtered-empty recovery");
        }
        clear.click();
      } else {
        await fixture.result().table.setSearch({ status: "ready" });
      }
    });
    await waitForCard(() => expect(fixture.result().query.isPlaceholderData).toBe(true));
    expect(fixture.container.querySelectorAll('tbody [data-slot="skeleton"]')).toHaveLength(10);
    expect(
      fixture.container.querySelector('[role="group"][aria-label="Records"] > output')?.textContent,
    ).toContain("Loading");
    expect(fixture.container.textContent).not.toContain("No records yet");
    expect(fixture.container.textContent).not.toContain("No matching results");
    expect(
      [...fixture.container.querySelectorAll("button")].some(
        (button) => button.textContent === "Clear filters",
      ),
    ).toBe(false);
    await act(async () => pending.resolve(filtered ? emptyPage : PAGE));
    await waitForCard(() => expect(fixture.result().query.isPlaceholderData).toBe(false));
    expect(fixture.container.querySelector('[data-slot="skeleton"]')).toBeNull();
    expect(fixture.container.textContent).toContain(filtered ? "No records yet" : "First record");
    expect(fixture.result().table.search.status).toBe(filtered ? undefined : "ready");
  },
);

it("defers custom empty content until the new zero-row address is confirmed", async () => {
  const emptyPage = {
    ...PAGE,
    items: [],
    pagination: { ...PAGE.pagination, total: 0, pageCount: 0 },
  };
  const fixture = await mountCard({
    response: Promise.resolve(emptyPage),
    empty: <p>Custom empty</p>,
  });
  await waitForCard(() => expect(fixture.container.textContent).toContain("Custom empty"));
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  await act(async () => fixture.result().table.setSearch({ status: "queued" }));
  await waitForCard(() => expect(fixture.result().query.isPlaceholderData).toBe(true));
  expect(fixture.container.querySelectorAll('tbody [data-slot="skeleton"]')).toHaveLength(10);
  expect(
    fixture.container.querySelector('[role="group"][aria-label="Records"] > output')?.textContent,
  ).toContain("Loading");
  expect(fixture.container.textContent).not.toContain("Custom empty");
  await act(async () => pending.resolve(emptyPage));
  await waitForCard(() => expect(fixture.result().query.isPlaceholderData).toBe(false));
  expect(fixture.container.textContent).toContain("Custom empty");
});

it("keeps skeleton cells within native visible columns, pins and density without invoking real cells", async () => {
  const pending = Promise.withResolvers<Page>();
  const cell = vi.fn<() => string>(() => "Rendered record");
  const columns = COLUMN_HELPER.columns([
    COLUMN_HELPER.accessor("title", { header: "Title", cell }),
    COLUMN_HELPER.accessor("priority", { header: "Priority", meta: { valueType: "number" } }),
    COLUMN_HELPER.accessor("status", { header: "Status" }),
  ]);
  const fixture = await mountCard({
    columns,
    response: pending.promise,
    settings: {
      value: {
        order: ["priority", "title", "status"],
        hidden: ["status"],
        density: "compact",
        pinning: { start: [], end: ["title"] },
      },
      onChange: () => {},
    },
  });
  const cells = [
    ...fixture.container.querySelectorAll<HTMLTableCellElement>("tbody tr:first-child td"),
  ];
  expect(cells).toHaveLength(2);
  expect(cells.every((entry) => entry.classList.contains("py-2"))).toBe(true);
  expect(cells[0]?.classList.contains("text-end")).toBe(true);
  expect(cells[1]?.style.position).toBe("sticky");
  expect(cells[1]?.style.width).toBe("var(--col-0-size)");
  expect(fixture.container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(10);
  expect(cell).not.toHaveBeenCalled();
  await act(async () => pending.resolve(PAGE));
  await waitForCard(() => expect(fixture.container.textContent).toContain("Rendered record"));
  expect(fixture.container.querySelector('[data-slot="skeleton"]')).toBeNull();
});

it("keeps retained real cells memoized during a live native resize", async () => {
  const cell = vi.fn<() => string>(() => "Rendered record");
  const fixture = await mountCard({
    columns: COLUMN_HELPER.columns([COLUMN_HELPER.accessor("title", { header: "Title", cell })]),
    toolbar: false,
  });
  await waitForCard(() => expect(fixture.container.textContent).toContain("Rendered record"));
  const renders = cell.mock.calls.length;
  const handle = fixture.container.querySelector('[role="separator"][aria-label="Resize Title"]');
  if (!(handle instanceof HTMLElement)) {
    throw new Error("Expected native resize handle");
  }
  await act(async () =>
    handle.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 132, bubbles: true })),
  );
  expect(cell).toHaveBeenCalledTimes(renders);
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 132, bubbles: true })),
  );
});

it.each(["keyword", "sort", "page"])(
  "retains row nodes with indeterminate Primary progress during a %s request",
  async (change) => {
    const fixture = await mountCard();
    await waitForCard(() => expect(fixture.container.textContent).toContain("First record"));
    const row = fixture.container.querySelector("tbody tr");
    const pending = Promise.withResolvers<Page>();
    fixture.request.mockReturnValueOnce(pending.promise);
    await act(async () => {
      if (change === "keyword") {
        await fixture.result().table.setSearch({ q: "Second" });
      } else if (change === "sort") {
        await fixture.result().table.setSearch({ sort: "-title" });
      } else {
        await fixture.result().table.setSearch({ page: 2 });
      }
    });
    await waitForCard(() => expect(fixture.result().query.isPlaceholderData).toBe(true));
    expect(fixture.container.querySelector("tbody tr")).toBe(row);
    expect(row?.textContent).toContain("First record");
    expect(fixture.container.querySelector('[data-slot="skeleton"]')).toBeNull();
    const progress = fixture.container.querySelector('[data-slot="table-progress"] > div');
    expect(progress?.classList.contains("bg-primary")).toBe(true);
    expect(progress?.classList.contains("animate-navigation-progress")).toBe(true);
    expect(progress?.classList.contains("motion-reduce:animate-none")).toBe(true);
    await act(async () =>
      pending.resolve({
        ...PAGE,
        pagination: {
          ...PAGE.pagination,
          page: change === "page" ? 2 : 1,
          pageCount: change === "page" ? 2 : 1,
          total: change === "page" ? 51 : 1,
          hasPreviousPage: change === "page",
        },
      }),
    );
    await waitForCard(() => expect(fixture.result().query.isFetching).toBe(false));
    expect(fixture.container.querySelector('[data-slot="table-progress"]')).toBeNull();
  },
);

it("shows skeletons while refreshing its own zero-row response, then restores confirmed empty or failure", async () => {
  const emptyPage = {
    ...PAGE,
    items: [],
    pagination: { ...PAGE.pagination, total: 0, pageCount: 0 },
  };
  const fixture = await mountCard({
    search: { status: "queued" },
    response: Promise.resolve(emptyPage),
  });
  await waitForCard(() => expect(fixture.container.textContent).toContain("No matching results"));
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  let fetching: ReturnType<Query["refetch"]> | undefined;
  await act(async () => {
    fetching = fixture.result().query.refetch();
  });
  await waitForCard(() => expect(fixture.result().query.isFetching).toBe(true));
  expect(fixture.result().query.isPlaceholderData).toBe(false);
  expect(fixture.container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(10);
  expect(fixture.container.textContent).not.toContain("No matching results");
  expect(
    [...fixture.container.querySelectorAll("button")].some(
      (button) => button.textContent === "Clear filters",
    ),
  ).toBe(false);
  await act(async () => {
    pending.reject(new TenonCommunicationException("network"));
    await fetching;
  });
  await waitForCard(() => expect(fixture.result().query.isError).toBe(true));
  expect(fixture.container.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(fixture.container.textContent).toContain("No matching results");
  expect(fixture.container.querySelector('[role="alert"]')?.textContent).toContain("Try again");
});

it.each([false, true])(
  "aborted A cannot correct newer B or seed its effective key (memory=%s)",
  async (memory) => {
    const fixture = await mountCard({ memory });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const first = Promise.withResolvers<Page>();
    const second = Promise.withResolvers<Page>();
    fixture.request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await act(async () => fixture.result().table.replaceSearch({ q: "A", page: 99 }));
    await waitForCard(() => expect(fixture.request).toHaveBeenCalledTimes(2));
    await act(async () => fixture.result().table.replaceSearch({ q: "B", page: 3 }));
    await waitForCard(() => expect(fixture.request).toHaveBeenCalledTimes(3));
    expect(fixture.request.mock.calls[1]?.[1].signal.aborted).toBe(true);
    expect(fixture.result().table.input.page).toBe(3);
    await act(async () =>
      second.resolve({
        ...PAGE,
        pagination: {
          ...PAGE.pagination,
          page: 3,
          total: 101,
          pageCount: 3,
          hasPreviousPage: true,
        },
      }),
    );
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    await act(async () => first.resolve(PAGE));
    expect(fixture.result().table.input).toMatchObject({ q: "B", page: 3 });
    expect(fixture.queryClient.getQueryData(fixture.options({ q: "A" }).queryKey)).toBeUndefined();
  },
);

it("ignores unobserved cached source data until a fresh read completes", async () => {
  const fixture = await mountCard();
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  fixture.queryClient.setQueryData(fixture.options({ page: 99 }).queryKey, PAGE);
  await act(async () => fixture.result().table.setSearch({ page: 99 }));
  expect(fixture.result().query.isFetchedAfterMount).toBe(false);
  expect(fixture.result().table.input.page).toBe(99);
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  let refresh: ReturnType<Query["refetch"]> | undefined;
  await act(async () => {
    refresh = fixture.result().query.refetch();
  });
  await waitForCard(() => expect(fixture.result().query.isFetching).toBe(true));
  expect(fixture.result().table.input.page).toBe(99);
  await act(async () => {
    pending.resolve(PAGE);
    await refresh;
  });
  await waitForCard(() => expect(fixture.result().table.input.page).toBe(1));
  expect(fixture.request).toHaveBeenCalledTimes(2);
});

it("corrects one successful page-99 request under StrictMode after the aborted rehearsal", async () => {
  const pending = Promise.withResolvers<Page>();
  const fixture = await mountCard({
    strict: true,
    search: { page: 99 },
    response: pending.promise,
  });
  expect(fixture.request.mock.calls.filter(([, context]) => context.signal.aborted)).toHaveLength(
    1,
  );
  expect(fixture.request.mock.calls.filter(([, context]) => !context.signal.aborted)).toHaveLength(
    1,
  );
  await act(async () => pending.resolve(PAGE));
  await waitForCard(() => expect(fixture.result().table.input.page).toBe(1));
  expect(fixture.request).toHaveBeenCalledTimes(2);
  expect(fixture.result().query.isFetchedAfterMount).toBe(false);
});

// Native button clicks operate the shipped Base UI select and its portalled options.
async function selectOption(label: string, valueLabel: string) {
  const trigger = document.querySelector(`button[aria-label="${label}"]`);
  if (!(trigger instanceof HTMLButtonElement)) {
    throw new Error(`Missing select ${label}`);
  }
  await act(async () => trigger.click());
  const option = [...document.querySelectorAll("[role=option]")].find(
    (element) => element.textContent === valueLabel,
  );
  if (!(option instanceof HTMLElement)) {
    throw new Error(`Missing option ${valueLabel}`);
  }
  await act(async () => option.click());
}

// Column filters retain native menu keyboard/selection semantics rather than a second state model.
async function selectColumnOption(label: string, valueLabel: string) {
  const trigger = document.querySelector(`th button[aria-label^="Filter ${label}"]`);
  if (!(trigger instanceof HTMLButtonElement)) {
    throw new Error(`Missing column filter ${label}`);
  }
  await act(async () => trigger.click());
  const option = [
    ...document.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]'),
  ].find((element) => element.textContent === valueLabel);
  if (!(option instanceof HTMLElement)) {
    throw new Error(`Missing column option ${valueLabel}`);
  }
  await act(async () => option.click());
  await act(async () =>
    document
      .querySelector('[role="menu"]')
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
}

it("shares schema-owned multi-enum selections with ordinary fields and keeps clear distinct from empty values", async () => {
  const fixture = await mountCard({ memory: true });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await selectColumnOption("Status", "Done");
  expect(fixture.result().table.search.status).toBe("ready");
  await selectColumnOption("Status", "Loading…");
  expect(fixture.result().table.search.status).toStrictEqual(["queued", "ready"]);
  await selectColumnOption("Status", "Status: All");
  expect(fixture.result().table.search.status).toBeUndefined();
  expect(fixture.container.querySelector('button[aria-label="Fallback status"]')).toBeNull();
  expect(fixture.container.querySelector('button[aria-label="Enabled"]')).toBeNull();
  expect(fixture.navigate).not.toHaveBeenCalled();
});

it("keeps failed-address column filters usable and preserves clearing, page reset and history", async () => {
  const start = { page: 3, status: "queued", foreign: "kept" };
  const thirdPage = {
    ...PAGE,
    pagination: { ...PAGE.pagination, page: 3, total: 101, pageCount: 3, hasPreviousPage: true },
  };
  const fixture = await mountCard({
    search: start,
    response: Promise.resolve(thirdPage),
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const firstInput = fixture.result().table.input;
  const firstHref = fixture.router.state.location.href;
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  await selectColumnOption("Status", "Done");
  await waitForCard(() => expect(fixture.result().query.isPlaceholderData).toBe(true));
  expect(fixture.result().table.input).toMatchObject({
    page: 1,
    filter: {
      combinator: "and",
      rules: [{ field: "status", operator: "in", value: ["queued", "ready"] }],
    },
  });
  expect(fixture.container.textContent).toContain("First record");
  expect(fixture.history.length).toBe(2);
  await act(async () => pending.reject(new TenonCommunicationException("network")));
  await waitForCard(() => expect(fixture.result().query.isError).toBe(true));
  const failedHref = fixture.router.state.location.href;
  const headerFilter = fixture.container.querySelector('th button[aria-label^="Filter Status:"]');
  if (!(headerFilter instanceof HTMLButtonElement)) {
    throw new Error("Expected a usable failed-address header filter");
  }
  expect(fixture.container.querySelectorAll("tbody tr")).toHaveLength(0);
  expect(fixture.container.textContent).not.toContain("Total:");
  expect(fixture.container.textContent).not.toContain("First record");
  expect(
    fixture.container
      .querySelector("table")
      ?.contains(fixture.container.querySelector('[role="alert"]')),
  ).toBe(false);
  await act(async () => headerFilter.click());
  const checked = [...document.querySelectorAll('[role="menuitemcheckbox"][aria-checked="true"]')];
  expect(checked.map((item) => item.textContent)).toStrictEqual(["Loading…", "Done"]);
  const clear = [...document.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]')].find(
    (item) => item.textContent === "Status: All",
  );
  if (!(clear instanceof HTMLElement)) {
    throw new Error("Expected the column menu's clear entry");
  }
  // Back may reread expired data; serve each address's page instead of fabricating a correction.
  fixture.request.mockImplementation(async (input) => (input.page === 3 ? thirdPage : PAGE));
  await act(async () => clear.click());
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  expect(fixture.result().table.search.status).toBeUndefined();
  expect(Object.hasOwn(fixture.router.state.location.search, "status")).toBe(false);
  expect(Object.hasOwn(fixture.router.state.location.search, "page")).toBe(false);
  expect(fixture.router.state.location.search).toEqual({ foreign: "kept" });
  expect(fixture.router.state.location.hash).toBe("details");
  expect(fixture.history.length).toBe(3);
  expect(fixture.request).toHaveBeenCalledTimes(3);
  await act(async () => fixture.history.back());
  await waitForCard(() => expect(fixture.router.state.location.href).toBe(failedHref));
  expect(fixture.result().table.search.status).toStrictEqual(["queued", "ready"]);
  await act(async () => {
    await fixture.queryClient.invalidateQueries({
      queryKey: fixture.options(firstInput).queryKey,
      exact: true,
      refetchType: "none",
    });
  });
  await act(async () => fixture.history.back());
  await waitForCard(() => {
    expect(fixture.router.state.location.href).toBe(firstHref);
    expect(fixture.result().query.isFetching).toBe(false);
  });
  expect(fixture.request.mock.calls.filter(([input]) => input.page === 3)).toHaveLength(2);
  expect(fixture.result().table.search).toStrictEqual({ page: 3, status: "queued" });
});

it("keeps omitted/grouped query fields in the panel without unmatched toolbar quick controls", async () => {
  const grouped = COLUMN_HELPER.columns(
    [
      COLUMN_HELPER.group({
        id: "rank",
        header: "Group rank",
        columns: COLUMN_HELPER.columns([COLUMNS[0]].filter((column) => column !== undefined)),
      }),
      COLUMNS[1],
    ].filter((column) => column !== undefined),
  );
  const fixture = await mountCard({ columns: grouped });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  expect(fixture.container.querySelector('button[aria-label="Group rank"]')).toBeNull();
  expect(fixture.container.querySelector('button[aria-label^="Filter Group rank"]')).toBeNull();
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  expect(fixture.container.querySelector('section[aria-label="Filters"]')?.textContent).toContain(
    "Group rank",
  );
  expect(fixture.container.querySelector('section[aria-label="Filters"]')?.textContent).toContain(
    "priority",
  );
});

it("inherits declared capabilities under native ids and retains criteria hidden by field metadata", async () => {
  const columns = createTableColumns(DEFINITION, {
    title: { id: "displayTitle", header: "Record title", meta: { search: { quickFilter: false } } },
    status: { header: "Status", enumOptions: ENUM_OPTIONS, meta: { search: false } },
    enabled: { header: "Enabled", meta: { search: { advancedFilter: false } } },
    priority: {
      id: "score",
      header: "Priority",
      meta: { search: { quickFilter: true, advancedFilter: true } },
    },
    id: { header: "Identifier", meta: { search: { quickFilter: true, advancedFilter: true } } },
  });
  const fixture = await mountCard({
    columns,
    search: { status: "ready", enabled: false, priority: 0 },
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  expect(fixture.container.querySelector('button[aria-label^="Filter Record title"]')).toBeNull();
  expect(fixture.container.querySelector('button[aria-label^="Filter Status"]')).toBeNull();
  expect(fixture.container.querySelector('button[aria-label^="Filter Enabled"]')).not.toBeNull();
  expect(fixture.container.querySelector('button[aria-label^="Filter Priority"]')).not.toBeNull();
  expect(fixture.container.querySelector('button[aria-label^="Filter Identifier"]')).toBeNull();
  const sortable = fixture.container.querySelector<HTMLButtonElement>(
    'thead th[aria-sort="ascending"] button',
  );
  expect(sortable?.textContent).toContain("Record title");
  await act(async () => sortable?.click());
  await waitForCard(() => expect(fixture.result().table.search.sort).toBe("title"));
  await act(async () =>
    fixture.container
      .querySelector<HTMLButtonElement>('thead th[aria-sort="ascending"] button')
      ?.click(),
  );
  await waitForCard(() => expect(fixture.result().table.search.sort).toBe("-title"));
  const priorityHeader = [...fixture.container.querySelectorAll("th")].find((header) =>
    header.textContent?.includes("Priority"),
  );
  expect(priorityHeader?.hasAttribute("aria-sort")).toBe(false);
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  const panel = fixture.container.querySelector('section[aria-label="Filters"]');
  const names = [...(panel?.querySelectorAll("label") ?? [])].map((label) =>
    label.textContent?.replace(/:$/, ""),
  );
  expect(names).toContain("Record title");
  expect(names).toContain("Priority");
  expect(names).not.toContain("Status");
  expect(names).not.toContain("Enabled");
  expect(names).not.toContain("Identifier");
  const title = panel?.querySelector<HTMLInputElement>('input[type="text"]');
  if (!title) {
    throw new Error("Expected inherited ordinary field");
  }
  await act(async () => typeInput(title, "Ada"));
  await act(async () =>
    [...fixture.container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')]
      .find((button) => button.textContent === "Search")
      ?.click(),
  );
  await waitForCard(() =>
    expect(fixture.result().table.search).toMatchObject({
      title: "Ada",
      status: "ready",
      enabled: false,
      priority: 0,
    }),
  );
});

it("keeps a hidden applied enum readable in the builder without exposing it to new rules", async () => {
  const filter = {
    combinator: "and",
    rules: [{ field: "status", operator: "in", value: ["ready"] }],
  } satisfies NonNullable<Controller["search"]["filter"]>;
  const columns = createTableColumns(DEFINITION, {
    title: { header: "Record title" },
    status: { header: "Status", enumOptions: ENUM_OPTIONS, meta: { search: false } },
  });
  const fixture = await mountCard({ columns, search: { filter } });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  await act(async () => {
    await import("./components/advanced-filter/components/condition-builder/condition-builder.tsx");
  });
  const panel = fixture.container.querySelector('section[aria-label="Filters"]');
  expect.soft(panel?.querySelector('[data-testid="fields"]')?.textContent).toContain("Status");
  expect.soft(panel?.textContent).toContain("Done");
  await act(async () => panel?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
  expect(fixture.result().table.search.filter).toStrictEqual(filter);
  const addRule = [...(panel?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (button) => button.textContent === "Add rule",
  );
  if (!addRule) {
    throw new Error("Expected a builder add-rule control");
  }
  await act(async () => addRule.click());
  const selectors = [
    ...(panel?.querySelectorAll<HTMLButtonElement>('[data-testid="fields"]') ?? []),
  ];
  expect(selectors).toHaveLength(2);
  expect(selectors[1]?.textContent).toContain("Record title");
  await act(async () => selectors[1]?.click());
  expect(
    [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
  ).not.toContain("Status");
  expect(fixture.result().table.search.filter).toStrictEqual(filter);
});

it("preserves false and zero in ordinary controls and distinguishes empty enum members from clearing", async () => {
  const fixture = await mountCard({ memory: true });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  const number = fixture.container.querySelector<HTMLInputElement>('input[type="number"]');
  if (!number) {
    throw new Error("Expected an ordinary number");
  }
  await act(async () => typeInput(number, "0"));
  await selectOption("Enabled", "No");
  await selectOption("Code", "Empty code");
  await act(async () =>
    [...fixture.container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')]
      .find((button) => button.textContent === "Search")
      ?.click(),
  );
  expect(fixture.result().table.search).toMatchObject({ priority: 0, enabled: false, code: "" });
  expect(fixture.result().table.input.filter).toMatchObject({
    combinator: "and",
    rules: expect.arrayContaining([
      { field: "priority", operator: "=", value: 0 },
      { field: "enabled", operator: "=", value: false },
      { field: "code", operator: "in", value: [""] },
    ]),
  });
});

it("opens the advanced form above the separate table card and moves focus into it", async () => {
  const fixture = await mountCard();
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const toggle = fixture.container.querySelector('button[aria-label^="Filters"]');
  const card = fixture.container.querySelector('section[aria-label="Records"]');
  if (!(toggle instanceof HTMLButtonElement) || !card) {
    throw new Error("Expected the table card and advanced icon action");
  }
  expect(toggle.textContent).toBe("");
  expect(card.contains(toggle)).toBe(true);
  await act(async () => toggle.click());
  const panel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  expect(panel).not.toBeNull();
  expect(card.contains(panel)).toBe(false);
  expect(panel?.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(document.activeElement).toBe(panel);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
    "Normal filters",
  );
});

// Use the real mode tabs so existing builder regressions continue to exercise RQB.
async function clickFilterTab(container: HTMLElement, label: string) {
  const tab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (element) => element.textContent === label,
  );
  if (!tab) {
    throw new Error(`Expected filter tab: ${label}`);
  }
  await act(async () => tab.click());
  await waitForCard(() => {
    if (label === "Condition builder" && !container.querySelector('button[title="Add rule"]')) {
      throw new Error("Expected mounted condition builder");
    }
  });
}

it("converts current ordinary edits to JSON only on builder Apply and replaces that source on valid empty Search", async () => {
  const fixture = await mountCard({
    search: { q: "First", status: "ready", sort: "-title", foreign: "keep" },
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  const title = fixture.container.querySelector<HTMLInputElement>('input[type="text"]');
  const priority = fixture.container.querySelector<HTMLInputElement>('input[type="number"]');
  if (!title || !priority) {
    throw new Error("Expected generated ordinary fields");
  }
  await act(async () => {
    typeInput(title, "Ada");
    typeInput(priority, "0");
  });
  expect(fixture.navigate).not.toHaveBeenCalled();
  expect(
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filter Status"]')
      ?.disabled,
  ).toBe(true);
  await clickFilterTab(fixture.container, "Condition builder");
  expect(
    [...fixture.container.querySelectorAll<HTMLInputElement>("input")].map((input) => input.value),
  ).toContain("Ada");
  expect(fixture.navigate).not.toHaveBeenCalled();
  await act(async () =>
    [...fixture.container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')]
      .find((button) => button.textContent === "Apply")
      ?.click(),
  );
  await waitForCard(() => expect(fixture.result().table.search.filter).toBeDefined());
  expect(fixture.result().table.search).not.toHaveProperty("status");
  expect(fixture.result().table.search).not.toHaveProperty("priority");
  expect(fixture.result().table.input.filter?.rules).toStrictEqual([
    { field: "title", operator: "contains", value: "Ada" },
    { field: "priority", operator: "=", value: 0 },
    { field: "status", operator: "in", value: ["ready"] },
  ]);
  const href = fixture.router.state.location.href;
  await clickFilterTab(fixture.container, "Normal filters");
  expect(fixture.router.state.location.href).toBe(href);
  expect(fixture.container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe("");
  await act(async () =>
    [...fixture.container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')]
      .find((button) => button.textContent === "Search")
      ?.click(),
  );
  await waitForCard(() => expect(fixture.result().table.search.filter).toBeUndefined());
  expect(fixture.result().table.search).toStrictEqual({ q: "First", sort: "-title" });
  expect(fixture.router.parseLocation(fixture.history.location).search).toHaveProperty(
    "foreign",
    "keep",
  );
});

it("opens OR expressions in the builder and selects an empty ordinary draft without changing applied results", async () => {
  const filter = {
    combinator: "or",
    rules: [{ field: "title", operator: "contains", value: "First" }],
  } as const;
  const fixture = await mountCard({ search: { filter, status: "ready", foreign: "keep" } });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
    "Condition builder",
  );
  const calls = fixture.request.mock.calls.length;
  const href = fixture.router.state.location.href;
  await clickFilterTab(fixture.container, "Normal filters");
  expect(fixture.container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe("");
  expect(fixture.router.state.location.href).toBe(href);
  expect(fixture.request).toHaveBeenCalledTimes(calls);
  expect(fixture.result().table.search).not.toHaveProperty("status");
  expect(fixture.container.textContent).not.toContain("Clear draft and switch");
});

it("seeds each reopening from its committed source and keeps simple builder output as JSON", async () => {
  const fixture = await mountCard({ memory: true });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await act(async () =>
    fixture.result().table.setFilter({
      combinator: "and",
      rules: [{ field: "title", operator: "contains", value: "First" }],
    }),
  );
  const toggle = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Filters"]',
  );
  await act(async () => toggle?.click());
  expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
    "Condition builder",
  );
  await clickFilterTab(fixture.container, "Normal filters");
  await act(async () => toggle?.click());
  await act(async () => toggle?.click());
  expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
    "Condition builder",
  );
  await waitForCard(() =>
    expect(fixture.container.querySelector('button[title="Add rule"]')).not.toBeNull(),
  );
  await act(async () =>
    [...fixture.container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Clear filters")
      ?.click(),
  );
  await waitForCard(() => expect(fixture.result().table.search.filter).toBeUndefined());
  expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
    "Normal filters",
  );
});

it("reopens advanced editing from committed filters after an unapplied draft", async () => {
  const fixture = await mountCard({
    search: {
      filter: {
        combinator: "and",
        rules: [{ field: "priority", operator: "=", value: 3 }],
      },
    },
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const toggle = fixture.container.querySelector('button[aria-label^="Filters"]');
  if (!(toggle instanceof HTMLButtonElement)) {
    throw new Error("Expected advanced toggle");
  }
  await act(async () => toggle.click());
  const input = fixture.container.querySelector('input[type="number"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected number editor");
  }
  expect(input.value).toBe("3");
  await act(async () => typeInput(input, "7"));
  expect(input.value).toBe("7");
  await act(async () => toggle.click());
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  const exitingPanel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  expect(exitingPanel === null || exitingPanel.closest("[inert]") !== null).toBe(true);
  await act(async () => toggle.click());
  const reopened = fixture.container.querySelector('input[type="number"]');
  if (!(reopened instanceof HTMLInputElement)) {
    throw new Error("Expected reopened number editor");
  }
  expect(reopened.value).toBe("3");
  expect(document.activeElement).toBe(
    document.getElementById(toggle.getAttribute("aria-controls") ?? ""),
  );
  expect(fixture.result().table.search.filter?.rules).toEqual([
    { field: "priority", operator: "=", value: 3 },
  ]);
  expect(fixture.request).toHaveBeenCalledOnce();
  expect(fixture.navigate).not.toHaveBeenCalled();
});

it.each([false, true])(
  "rebuilds open drafts from external simple and complex filter updates (memory=%s)",
  async (memory) => {
    const fixture = await mountCard({ memory });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const toggle = fixture.container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Filters"]',
    );
    await act(async () => toggle?.click());
    const input = fixture.container.querySelector<HTMLInputElement>('input[type="text"]');
    if (!input) {
      throw new Error("Expected normal text input");
    }
    await act(async () => typeInput(input, "Unapplied"));
    await act(async () =>
      fixture.result().table.setSearch({
        filter: {
          combinator: "and",
          rules: [{ field: "title", operator: "contains", value: "External" }],
        },
      }),
    );
    expect(fixture.container.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe(
      "External",
    );
    expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      "Condition builder",
    );
    await act(async () =>
      fixture.result().table.setSearch({
        filter: {
          combinator: "or",
          rules: [
            { field: "title", operator: "contains", value: "Ada" },
            { field: "title", operator: "contains", value: "Grace" },
          ],
        },
      }),
    );
    expect(fixture.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      "Condition builder",
    );
    expect(
      [...fixture.container.querySelectorAll<HTMLInputElement>('input[type="text"]')].map(
        (element) => element.value,
      ),
    ).toStrictEqual(["Ada", "Grace"]);
    expect(
      fixture.container.querySelector('button[aria-label="Filters, Conditions: 2"]'),
    ).not.toBeNull();
  },
);

it.each([false, { search: false, quickFilters: false, advancedFilter: false }] as const)(
  "hides configured controls while retaining the committed filters",
  async (toolbar) => {
    const fixture = await mountCard({
      toolbar,
      search: {
        q: "First",
        filter: {
          combinator: "and",
          rules: [{ field: "title", operator: "contains", value: "First" }],
        },
      },
    });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    expect(fixture.container.querySelector('input[type="search"]')).toBeNull();
    expect(fixture.container.querySelector('button[aria-label^="Filter Status"]')).toBeNull();
    expect(fixture.container.querySelector("button[aria-controls]")).toBeNull();
    expect(fixture.request.mock.calls[0]?.[0]).toMatchObject({
      q: "First",
      filter: { combinator: "and" },
    });
  },
);

it("accepts custom empty content and an interactive toolbar component", async () => {
  // Module-owned toolbar content keeps its local state through built-in disclosures.
  function LocalAction() {
    const [count, setCount] = useState(0);
    return (
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        Local action {count}
      </button>
    );
  }
  const fixture = await mountCard({
    response: Promise.resolve({ ...PAGE, items: [] }),
    empty: <p>Custom empty</p>,
    toolbar: {
      extra: <LocalAction />,
      search: { placeholder: "Find a record" },
      tools: { settings: false, fullscreen: true },
    },
  });
  await waitForCard(() => expect(fixture.container.textContent).toContain("Custom empty"));
  expect(fixture.container.textContent).toContain("Local action 0");
  expect(
    fixture.container.querySelector<HTMLInputElement>('input[type="search"]')?.placeholder,
  ).toBe("Find a record");
  const extra = [...fixture.container.querySelectorAll("button")].find(
    (button) => button.textContent === "Local action 0",
  );
  const advanced = fixture.container.querySelector('button[aria-label^="Filters"]');
  const search = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label="Show search"]',
  );
  const refresh = fixture.container.querySelector('button[aria-label="Refresh"]');
  const fullscreen = fixture.container.querySelector('button[aria-label="Full screen"]');
  if (!extra || !search || !advanced || !refresh || !fullscreen) {
    throw new Error("Expected custom content and the configured built-in toolbar controls");
  }
  expect(extra.compareDocumentPosition(search)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(search.compareDocumentPosition(advanced)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(advanced.compareDocumentPosition(refresh)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(refresh.compareDocumentPosition(fullscreen)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(fixture.container.querySelector('button[aria-label="Settings"]')).toBeNull();
  await act(async () => extra.click());
  expect(extra.textContent).toBe("Local action 1");
  await act(async () => search.click());
  expect(search.getAttribute("aria-expanded")).toBe("true");
  expect(extra.textContent).toBe("Local action 1");
  await act(async () => extra.click());
  expect(extra.textContent).toBe("Local action 2");
  expect(fixture.request).toHaveBeenCalledOnce();
  expect(fixture.navigate).not.toHaveBeenCalled();
});

// React's controlled inputs observe native setter/input events without a test-only component seam.
function typeInput(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Expected native input setter");
  }
  descriptor.set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

it.each([false, true])(
  "scopes pending keywords to URL or local state (memory=%s)",
  async (memory) => {
    const fixture = await mountCard({ memory });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const input = fixture.container.querySelector('input[type="search"]');
    if (!(input instanceof HTMLInputElement)) {
      throw new Error("Expected keyword input");
    }
    const trigger = fixture.container.querySelector(`button[aria-controls="${input.id}"]`);
    if (!(trigger instanceof HTMLButtonElement)) {
      throw new Error("Expected keyword disclosure");
    }
    await act(async () => trigger.click());
    await act(async () => typeInput(input, "Draft"));
    await act(async () => {
      await fixture.router.navigate({
        to: ".",
        unsafeRelative: "path",
        search: true,
        hash: "another",
        resetScroll: false,
      });
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 320));
    });
    await waitForCard(() =>
      expect(fixture.result().table.search.q).toBe(memory ? "Draft" : undefined),
    );
    expect(input.value).toBe(memory ? "Draft" : "");
    if (memory) {
      await act(async () => typeInput(input, "Retired draft"));
      await act(async () => fixture.result().table.setSearch({ status: "ready" }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 320));
      });
    }
    expect(input.value).toBe(memory ? "Draft" : "");
    expect(fixture.result().table.search.q).toBe(memory ? "Draft" : undefined);
  },
);

it.each([false, true])(
  "commits a collapsed keyword draft without disclosure navigation (memory=%s)",
  async (memory) => {
    const fixture = await mountCard({ memory });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const input = fixture.container.querySelector('input[type="search"]');
    if (!(input instanceof HTMLInputElement)) {
      throw new Error("Expected the retained keyword input");
    }
    const trigger = fixture.container.querySelector(`button[aria-controls="${input.id}"]`);
    if (!(trigger instanceof HTMLButtonElement)) {
      throw new Error("Expected keyword disclosure");
    }
    const originalHref = fixture.router.state.location.href;
    await act(async () => trigger.click());
    expect(document.activeElement).toBe(input);
    expect(fixture.navigate).not.toHaveBeenCalled();
    expect(fixture.request).toHaveBeenCalledOnce();
    await act(async () => typeInput(input, "Disclosure"));
    await act(async () => trigger.click());
    expect(input.closest("[inert]")).not.toBeNull();
    expect(fixture.result().table.search.q).toBeUndefined();
    expect(fixture.router.state.location.href).toBe(originalHref);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 320));
    });
    await waitForCard(() => expect(fixture.result().table.search.q).toBe("Disclosure"));
    expect(fixture.request).toHaveBeenCalledTimes(2);
    expect(fixture.history.length).toBe(1);
    expect(fixture.router.state.location.search).toEqual(memory ? {} : { q: "Disclosure" });
    expect(trigger.getAttribute("aria-label")).toBe("Show search (active: Disclosure)");
    await act(async () => trigger.click());
    expect(input.value).toBe("Disclosure");
    expect(document.activeElement).toBe(input);
    expect(fixture.request).toHaveBeenCalledTimes(2);
  },
);

it("generates advanced fields/operators, keeps language changes in the editor and applies only valid drafts", async () => {
  const fixture = await mountCard({ memory: true });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const toggle = fixture.container.querySelector('button[aria-label^="Filters"]');
  if (!(toggle instanceof HTMLButtonElement)) {
    throw new Error("Expected advanced toggle");
  }
  await act(async () => toggle.click());
  await clickFilterTab(fixture.container, "Condition builder");
  const add = [...fixture.container.querySelectorAll("button")].find(
    (button) => button.textContent === "Add rule",
  );
  if (!add) {
    throw new Error("Expected add condition action");
  }
  await act(async () => add.click());
  await selectOption("Field", "priority");
  const operator = fixture.container.querySelector('button[aria-label="Comparison"]');
  if (!(operator instanceof HTMLButtonElement)) {
    throw new Error("Expected operator selector");
  }
  await act(async () => operator.click());
  const operators = [...document.querySelectorAll("[role=option]")].map(
    (element) => element.textContent,
  );
  expect(operators).toContain("Between");
  expect(operators).not.toContain("Contains");
  await act(async () => {
    operator.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  const input = fixture.container.querySelector('input[type="number"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected number editor");
  }
  await act(async () => typeInput(input, "7"));
  expect(fixture.result().table.search.filter).toBeUndefined();
  await act(async () => {
    await fixture.i18n.changeLanguage("zh-CN");
  });
  expect(input.value).toBe("7");
  const apply = [...fixture.container.querySelectorAll("button")].find(
    (button) => button.textContent === "应用",
  );
  if (!apply) {
    throw new Error("Expected translated Apply action");
  }
  expect(apply.disabled).toBe(false);
  await act(async () => apply.click());
  await waitForCard(() =>
    expect(fixture.result().table.search.filter?.rules).toEqual([
      { field: "priority", operator: "=", value: 7 },
    ]),
  );
});

it.each([
  { memory: false, strict: false },
  { memory: true, strict: false },
  { memory: false, strict: true },
  { memory: true, strict: true },
])(
  "corrects final-page deletion with one invalidation read (memory=$memory, strict=$strict)",
  async ({ memory, strict }) => {
    // Keep the correction inside the real one-second freshness window even under concurrent test load.
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const fixture = await mountCard({ memory, strict });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const initialReads = fixture.request.mock.calls.length;
    fixture.request.mockResolvedValueOnce({
      ...PAGE,
      pagination: { ...PAGE.pagination, page: 2, total: 51, pageCount: 2, hasPreviousPage: true },
    });
    await act(async () => fixture.result().table.setSearch({ page: 2 }));
    await waitForCard(() => expect(fixture.result().query.data?.pagination.page).toBe(2));
    fixture.request.mockResolvedValue(PAGE);
    await act(async () => {
      await fixture.queryClient.invalidateQueries({ queryKey: ["card-records"] });
    });
    await waitForCard(() => expect(fixture.result().table.input.page).toBe(1));
    expect(fixture.request).toHaveBeenCalledTimes(initialReads + 2);
    await act(async () => {
      await fixture.result().query.refetch();
    });
    expect(fixture.request).toHaveBeenCalledTimes(initialReads + 3);
  },
);

it("renders native pending, new-address failure and same-address refresh failure", async () => {
  const fixture = await mountCard();
  await waitForCard(() => expect(fixture.container.textContent).toContain("First record"));
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  await act(async () => fixture.result().table.setSearch({ q: "Missing" }));
  expect(fixture.result().query.isPlaceholderData).toBe(true);
  expect(fixture.container.textContent).toContain("First record");
  await act(async () => {
    pending.reject(new TenonCommunicationException("network"));
  });
  await waitForCard(() => expect(fixture.container.querySelector("[role=alert]")).not.toBeNull());
  expect(fixture.container.textContent).not.toContain("First record");
  await act(async () => fixture.result().table.setSearch({ q: undefined }));
  fixture.request.mockRejectedValueOnce(new TenonCommunicationException("network"));
  await act(async () => {
    await fixture.result().query.refetch();
  });
  await waitForCard(() => expect(fixture.result().query.isError).toBe(true));
  expect(fixture.container.textContent).toContain("First record");
  expect(fixture.container.querySelector("[role=alert]")?.textContent).toContain("Try again");
});

it("keeps the public API inferred and excludes tools, pagination and draft tokens", () => {
  type Props = TenonTableProps<typeof DEFINITION>;
  expectTypeOf<Props["table"]["input"]>().toEqualTypeOf<Input>();
  expectTypeOf<NonNullable<Props["query"]["data"]>>().toEqualTypeOf<Page>();
  expectTypeOf<Extract<keyof Props, "rowClassName" | "tableRef">>().toEqualTypeOf<never>();
  expectTypeOf<
    Extract<keyof Props, "tools" | "pagination" | "draftScope">
  >().toEqualTypeOf<never>();
  expectTypeOf<
    Extract<keyof NonNullable<Props["filterLabels"]>, "missing">
  >().toEqualTypeOf<never>();
  type CursorProps = TenonTableProps<typeof DEFINITION, "cursor">;
  expectTypeOf<CursorProps>().toBeObject();
  const valid: EnumOptions<"queued" | "ready"> = ENUM_OPTIONS;
  // @ts-expect-error Every declared enum member needs one label.
  const missing: EnumOptions<"queued" | "ready"> = { queued: ENUM_OPTIONS.queued };
  // @ts-expect-error Rank options retain their numeric contract.
  const wrong: Props["filterLabels"] = { rank: { options: [{ value: "0", label: "Zero" }] } };
  expect(valid.ready.label).toBe("common:actions.done");
  expect(missing).toBeDefined();
  expect(wrong).toBeDefined();
});

it("checks enum metadata against real accessor values, including nullable string unions", () => {
  type MetadataRow = { id: string; status: "queued" | "ready" | null; rank: number };
  const helper = createColumnHelper<typeof TENON_TABLE_FEATURES, MetadataRow>();
  // Pin the row field so the helper's metadata inference cannot erase its nullable member.
  const status = helper.accessor<"status", MetadataRow["status"]>("status", {
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  });
  const enumType = status.meta?.valueType;
  const options =
    typeof enumType === "object" && enumType.type === "enum" ? enumType.options : undefined;
  expectTypeOf(options).toEqualTypeOf<EnumOptions<"queued" | "ready"> | undefined>();
  expectTypeOf(status).toEqualTypeOf<
    AccessorKeyColumnDef<typeof TENON_TABLE_FEATURES, MetadataRow, MetadataRow["status"]>
  >();
  expect(options?.ready.label).toBe("common:actions.done");
  // The upstream helper can narrow TValue from inline metadata; this real column pins the full row field.
  const missing = helper.accessor<"status", MetadataRow["status"]>("status", {
    // @ts-expect-error A string-union accessor requires labels for every non-null enum member.
    meta: { valueType: { type: "enum", options: { queued: ENUM_OPTIONS.queued } } },
  });
  expectTypeOf(missing).toEqualTypeOf<
    AccessorKeyColumnDef<typeof TENON_TABLE_FEATURES, MetadataRow, MetadataRow["status"]>
  >();
  helper.accessor("rank", {
    // @ts-expect-error Numeric accessor values cannot use enum metadata.
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  });
  helper.accessor("status", {
    // @ts-expect-error Only the implemented enum discriminator is a valid value type.
    meta: { valueType: { type: "missing", options: ENUM_OPTIONS } },
  });
});

it("rerenders only the affected row for flash and busy changes and registers the real focus fallback", async () => {
  const renders = new Map<string, number>();
  function RowProbe({ id }: { id: string }) {
    const state = useTableRowState(id);
    renders.set(id, (renders.get(id) ?? 0) + 1);
    return (
      <span>
        {id}:{state.isBusy ? "busy" : "idle"}
      </span>
    );
  }
  const columns = COLUMN_HELPER.columns([
    COLUMN_HELPER.display({ id: "probe", cell: ({ row }) => <RowProbe id={row.id} /> }),
  ]);
  const fixture = await mountCard({
    columns,
    toolbar: false,
    response: Promise.resolve({
      ...PAGE,
      items: [
        ...PAGE.items,
        {
          id: "two",
          title: "Second",
          status: "ready",
          enabled: false,
          rank: 0,
          priority: 3,
          code: "",
        },
      ],
    }),
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const actions = fixture.result().actions;
  const baseline = new Map(renders);
  vi.useFakeTimers();
  await act(async () => {
    actions.onAcknowledged({ rowId: "one" });
    vi.advanceTimersByTime(20);
  });
  expect(fixture.container.querySelector("tbody tr")?.classList.contains("table-row-flash")).toBe(
    true,
  );
  expect(renders.get("one")).toBe((baseline.get("one") ?? 0) + 1);
  expect(renders.get("two")).toBe(baseline.get("two"));
  const pending = Promise.withResolvers<void>();
  let running: Promise<void> | undefined;
  await act(async () => {
    running = actions.run("one", () => pending.promise, { success: "Saved" });
  });
  expect(fixture.container.textContent).toContain("one:busy");
  expect(renders.get("two")).toBe(baseline.get("two"));
  await act(async () => {
    pending.resolve();
    await running;
  });
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Records");
});

it.each(["Enable", "Restore"])(
  "returns focus to the usable row trigger after an unconfirmed immediate %s failure",
  async (operation) => {
    const pending = Promise.withResolvers<void>();
    const write = vi.fn<() => Promise<void>>(() => pending.promise);
    const feedback = vi.spyOn(toast, "add");
    let running: Promise<void> | undefined;
    const columns = COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.display({
        id: "actions",
        cell: ({ row }) => (
          <RowActionsMenu
            rowId={row.id}
            label={row.original.title}
            items={[
              {
                key: operation,
                label: operation,
                onSelect: () => {
                  running = fixture.result().actions.run(row.id, write, { success: "Saved" });
                },
              },
            ]}
          />
        ),
      }),
    ]);
    const first = PAGE.items[0];
    if (!first) {
      throw new Error("Expected first fixture row");
    }
    const fixture = await mountCard({
      columns,
      withToasts: true,
      response: Promise.resolve({
        ...PAGE,
        items: [first, { ...first, id: "two", title: "Second record" }],
        pagination: { ...PAGE.pagination, total: 2 },
      }),
    });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const trigger = fixture.container.querySelector<HTMLButtonElement>(
      '[data-row-action-id="one"]',
    );
    const second = fixture.container.querySelector<HTMLButtonElement>('[data-row-action-id="two"]');
    if (!trigger || !second) {
      throw new Error("Expected actual row menu triggers");
    }
    await act(async () => trigger.click());
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (element) => element.textContent === operation,
    );
    if (!item) {
      throw new Error("Expected immediate action in the real menu");
    }
    await act(async () => item.click());
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("aria-busy")).toBe("true");
    expect(second.disabled).toBe(false);
    expect(second.getAttribute("aria-busy")).toBe("false");
    expect(write).toHaveBeenCalledOnce();
    await act(async () => {
      pending.reject(new TenonCommunicationException("network"));
      await running;
    });
    await waitForCard(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    await waitForCard(() => expect(document.activeElement).toBe(trigger));
    expect(trigger.disabled).toBe(false);
    expect(trigger.getAttribute("aria-busy")).toBe("false");
    expect(feedback).toHaveBeenCalledOnce();
    expect(feedback).toHaveBeenCalledWith(expect.objectContaining({ type: "error", timeout: 0 }));
    expect(document.querySelector('[data-slot="toast-description"]')?.textContent).toContain(
      "We could not confirm the change. Refresh the list to check.",
    );
    await act(async () => trigger.click());
    await waitForCard(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
    expect(write).toHaveBeenCalledOnce();
  },
);

it.each(["immediate", "confirmation"] as const)(
  "keeps focus on the actual table when a %s write removes the action row",
  async (mode) => {
    const first = PAGE.items[0];
    if (!first) {
      throw new Error("Expected first fixture row");
    }
    const second: Page["items"][number] = { ...first, id: "two", title: "Second record" };
    const initial =
      mode === "immediate"
        ? PAGE
        : { ...PAGE, items: [...PAGE.items, second], pagination: { ...PAGE.pagination, total: 2 } };
    const next = {
      ...PAGE,
      items: mode === "immediate" ? [] : [second],
      pagination: {
        ...PAGE.pagination,
        total: mode === "immediate" ? 0 : 1,
        pageCount: mode === "immediate" ? 0 : 1,
      },
    };
    const Example = NiceModal.create((props: TableDialogProps) => (
      <ConfirmDialog
        {...props}
        title="Remove first record"
        tone="destructive"
        confirmLabel="Remove"
        onConfirm={async (acknowledge) => {
          await write();
          acknowledge({ rowId: "one" });
        }}
      />
    ));
    let running: Promise<void> | undefined;
    function select() {
      const actions = fixture.result().actions;
      if (mode === "immediate") {
        running = actions.run("one", write, { success: "Removed" });
      } else {
        void actions.open(Example, {});
      }
    }
    async function write() {
      fixture.request.mockResolvedValueOnce(next);
      await fixture.queryClient.invalidateQueries({
        queryKey: fixture.options(fixture.result().table.input).queryKey,
      });
    }
    const columns = COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
      COLUMN_HELPER.display({
        id: "actions",
        cell: ({ row }) => (
          <RowActionsMenu
            rowId={row.id}
            label={row.original.title}
            items={[{ key: "remove", label: "Remove", onSelect: select }]}
          />
        ),
      }),
    ]);
    const fixture = await mountCard({ columns, response: Promise.resolve(initial) });
    await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
    const trigger = fixture.container.querySelector<HTMLButtonElement>(
      '[data-row-action-id="one"]',
    );
    await act(async () => trigger?.click());
    // The native click returns before the write; let its menu-close commit precede async completion.
    await act(async () => document.querySelector<HTMLElement>('[role="menuitem"]')?.click());
    await act(async () => {
      await running;
    });
    await act(async () => {
      // The real popup retires after this completed action frame, as it can during an exit transition.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    });
    if (mode === "confirmation") {
      await act(
        async () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await act(async () =>
        document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]')?.click(),
      );
    }
    await waitForCard(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
    await waitForCard(() =>
      expect(fixture.container.querySelector('[data-row-action-id="one"]')).toBeNull(),
    );
    const table = fixture.container.querySelector<HTMLElement>(
      '[tabindex="-1"][aria-label="Records"]',
    );
    expect(table).not.toBeNull();
    expect(table?.getAttribute("role")).toBe("group");
    expect(table?.getAttribute("aria-label")).toBe("Records");
    expect(table?.querySelector("table")).not.toBeNull();
    expect(table?.closest('section[aria-label="Records"]')).not.toBeNull();
    // Operation completion precedes the primitive's final focus lifecycle; wait for its actual result.
    await waitForCard(() => expect(document.activeElement).toBe(table));
    await act(
      async () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(document.activeElement).toBe(table);
  },
);

it("keeps the named table focused when a real menu popup finishes its exit after its trigger disappears", async () => {
  let running: Promise<void> | undefined;
  function select() {
    running = fixture.result().actions.run("one", async () => {}, { success: "Saved" });
  }
  const columns = COLUMN_HELPER.columns([
    COLUMN_HELPER.accessor("title", { header: "Record title" }),
    COLUMN_HELPER.display({
      id: "actions",
      cell: ({ row }) => (
        <RowActionsMenu
          rowId={row.id}
          label={row.original.title}
          items={[{ key: "save", label: "Save", onSelect: select }]}
        />
      ),
    }),
  ]);
  const fixture = await mountCard({ columns });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const trigger = fixture.container.querySelector<HTMLButtonElement>('[data-row-action-id="one"]');
  if (!trigger) {
    throw new Error("Expected row trigger");
  }
  await act(async () => trigger.click());
  const popup = document.querySelector<HTMLElement>('[data-slot="dropdown-menu-content"]');
  if (!popup) {
    throw new Error("Expected real menu popup");
  }
  const exit = Promise.withResolvers<void>();
  // jsdom has no Web Animations API; hold the actual Base UI exit through that browser boundary.
  const animations = vi.fn<() => { finished: Promise<void> }[]>(() => [{ finished: exit.promise }]);
  Object.defineProperty(popup, "getAnimations", { configurable: true, value: animations });
  await act(async () => document.querySelector<HTMLElement>('[role="menuitem"]')?.click());
  await act(async () => {
    await running;
  });
  await waitForCard(() => expect(animations).toHaveBeenCalled());
  await act(
    async () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  expect(popup.isConnected).toBe(true);
  const parent = trigger.parentElement;
  await act(async () => trigger.remove());
  await act(async () => exit.resolve());
  await waitForCard(() => expect(popup.isConnected).toBe(false));
  await act(
    async () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Records");
  expect(document.activeElement?.getAttribute("role")).toBe("group");
  expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  parent?.append(trigger);
});

it("caps phone pins from the actual scrollport observer, restores wide pins and persists only the completed native width gesture", async () => {
  let measuredWidth = 900;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => measuredWidth);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  let notify: (() => void) | undefined;
  class PhoneObserver implements ResizeObserver {
    callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe(target: Element) {
      if (target.getAttribute("data-slot") === "table-container") {
        notify = () =>
          this.callback(
            [
              {
                target,
                contentRect: new DOMRect(0, 0, measuredWidth, 0),
                borderBoxSize: [],
                contentBoxSize: [],
                devicePixelContentBoxSize: [],
              },
            ],
            this,
          );
      }
    }
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", PhoneObserver);
  const saved: TenonTableSettings = {
    sizes: { title: 240, status: 200 },
    order: ["title", "status"],
    pinning: { start: ["title"], end: ["status"] },
  };
  const bytes = JSON.stringify(saved);
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({ settings: { value: saved, onChange } });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  function cells() {
    return [...fixture.container.querySelectorAll<HTMLElement>("tbody tr:first-child td")].filter(
      (cell) => !cell.hasAttribute("data-spacer"),
    );
  }
  expect(cells().map((cell) => cell.style.position)).toStrictEqual(["sticky", "sticky"]);
  await act(async () => {
    measuredWidth = 300;
    notify?.();
  });
  expect(cells().map((cell) => cell.style.position)).toStrictEqual(["", "sticky"]);
  expect(fixture.container.querySelector("table")?.style.getPropertyValue("--col-1-size")).toBe(
    "200px",
  );
  await act(async () => {
    measuredWidth = 180;
    notify?.();
  });
  expect(cells().map((cell) => cell.style.position)).toStrictEqual(["", ""]);
  await act(async () => {
    measuredWidth = 900;
    notify?.();
  });
  expect(cells().map((cell) => cell.style.position)).toStrictEqual(["sticky", "sticky"]);
  expect(onChange).not.toHaveBeenCalled();
  expect(JSON.stringify(saved)).toBe(bytes);
  const handle = fixture.container.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize Record title"]',
  );
  await act(async () =>
    handle?.dispatchEvent(new MouseEvent("mousedown", { clientX: 100, bubbles: true })),
  );
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 132, bubbles: true })),
  );
  await act(async () => {
    measuredWidth = 300;
    notify?.();
  });
  expect(cells().map((cell) => cell.style.position)).toStrictEqual(["", "sticky"]);
  expect(onChange).not.toHaveBeenCalled();
  await act(async () =>
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 132, bubbles: true })),
  );
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0]?.[0]?.sizes).toStrictEqual({ title: 272, status: 200 });
  expect(onChange.mock.calls[0]?.[0]?.pinning).toStrictEqual(saved.pinning);
  expect(onChange.mock.calls[0]?.[0]?.order).toStrictEqual(saved.order);
  expect(JSON.stringify(saved)).toBe(bytes);
  expect(fixture.request).toHaveBeenCalledOnce();
});
