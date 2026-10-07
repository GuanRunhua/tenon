// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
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
import { act, StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { RowActionsMenu } from "#/routes/_app/-components/row-actions-menu/row-actions-menu.tsx";
import { useTableRowState } from "#/routes/_app/-hooks/use-table-actions-context.ts";
import { useTableActions } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";
import { useTableSearch } from "#/routes/_app/-hooks/use-table-search.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { defineListQuery, FILTER_FIELD_TYPES, LIST_PAGINATION } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { TenonTable } from "./tenon-table.tsx";
import type {
  EnumOptions,
  TenonTableProps,
  TenonTableSettings,
  TENON_TABLE_FEATURES,
} from "./tenon-table.tsx";

const DEFINITION = defineListQuery({
  item: z.object({
    id: z.string(),
    title: z.string(),
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    priority: z.number(),
    code: z.string(),
  }),
  pagination: LIST_PAGINATION.OFFSET,
  search: ["title"],
  quickFilters: {
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    code: z.enum(["", "all"]),
  },
  filters: {
    title: { type: FILTER_FIELD_TYPES.TEXT },
    priority: { type: FILTER_FIELD_TYPES.NUMBER },
  },
  sort: ["title", "rank"],
  defaultSort: "title",
  defaultPageSize: 50,
});
type Input = z.output<typeof DEFINITION.input>;
type Page = z.output<typeof DEFINITION.output>;
type Controller = ReturnType<typeof useTableSearch<typeof DEFINITION>>;
type Key = readonly ["card-records", Input];
type Query = ReturnType<
  typeof usePaginatedQuery<z.input<typeof DEFINITION.input>, Page, Error, Key>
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
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Observe committed Router and Query state without changing their notification scheduling.
async function waitForCard(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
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
}: {
  search?: Record<string, unknown>;
  memory?: boolean;
  strict?: boolean;
  toolbar?: TenonTableProps<typeof DEFINITION>["toolbar"];
  response?: Promise<Page>;
  empty?: TenonTableProps<typeof DEFINITION>["empty"];
  columns?: TenonTableProps<typeof DEFINITION>["columns"];
  settings?: TenonTableProps<typeof DEFINITION>["settings"];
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
    input: z.input<typeof DEFINITION.input>,
  ): UseQueryOptions<Page, Error, Page, Key> & { queryFn: QueryFunction<Page, Key> } {
    const normalized = DEFINITION.input.parse(input);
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
  // Capture the committed real consumer without threading fixture state into production props.
  function PageView() {
    const table = useTableSearch(DEFINITION, { syncToUrl: !memory });
    const query = usePaginatedQuery(options, table.input);
    const actions = useTableActions({ query });
    useEffect(() => {
      current = { table, query, actions };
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
          <RouterProvider router={router} />
        </NiceModal.Provider>
      </QueryClientProvider>
    </I18nextProvider>
  );
  await act(async () => root?.render(strict ? <StrictMode>{content}</StrictMode> : content));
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
    'button[aria-label="Advanced filters"]',
  );
  await act(async () => advanced?.click());
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[title="Add rule"]')?.click(),
  );
  expect(document.body.textContent).toContain("Record title");
});

it("renders fixed widths and a spacer, persists resize only on release and supports keyboard/reset", async () => {
  const onChange = vi.fn<(next: TenonTableSettings | null) => void>();
  const fixture = await mountCard({ settings: { persistenceKey: "records", onChange } });
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  expect(fixture.container.querySelector("table")?.className).toContain("table-fixed");
  expect(fixture.container.querySelectorAll("th[data-spacer]")).toHaveLength(1);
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

it.each([false, { tools: { columns: false } }] as const)(
  "hides the columns trigger with toolbar %s",
  async (toolbar) => {
    const fixture = await mountCard({ toolbar });
    await waitForCard(() => expect(fixture.container.querySelector("table")).not.toBeNull());
    expect(fixture.container.querySelector('button[aria-label="Columns"]')).toBeNull();
  },
);

it("owns the columns tool by default and applies panel visibility edits to the grid", async () => {
  const fixture = await mountCard();
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  const trigger = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label="Columns"]',
  );
  expect(trigger).not.toBeNull();
  await act(async () => trigger?.click());
  await act(async () =>
    document.querySelector<HTMLElement>('[data-column-id="title"] [role="checkbox"]')?.click(),
  );
  expect(fixture.container.querySelector("tbody")?.textContent).not.toContain("First record");
  expect(fixture.result().table.search.sort).toBeUndefined();
});

it("reorders visible cells through panel moves and places the spacer before an end pin", async () => {
  const fixture = await mountCard();
  await waitForCard(() =>
    expect(fixture.container.querySelector("tbody")?.textContent).toContain("First record"),
  );
  await act(async () =>
    fixture.container.querySelector<HTMLButtonElement>('button[aria-label="Columns"]')?.click(),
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
  expect(
    [...fixture.container.querySelectorAll("tbody td")].map((cell) => cell.textContent),
  ).toStrictEqual(["Done", "First record", ""]);
  await select("title", "Pin right");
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
  await act(async () =>
    pending.resolve({
      ...PAGE,
      items: [],
      pagination: { ...PAGE.pagination, total: 0, pageCount: 0 },
    }),
  );
  await waitForCard(() => expect(fixture.container.textContent).toContain("No records yet"));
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
  const option = [...document.querySelectorAll('[role="menuitemradio"]')].find(
    (element) => element.textContent === valueLabel,
  );
  if (!(option instanceof HTMLElement)) {
    throw new Error(`Missing column option ${valueLabel}`);
  }
  await act(async () => option.click());
}

it("generates declared quick values with column labels, enum metadata and an unambiguous clear entry", async () => {
  const fixture = await mountCard({ memory: true });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  expect(fixture.container.querySelector('button[aria-label="Fallback status"]')).toBeNull();
  await selectColumnOption("Status", "Done");
  await waitForCard(() => expect(fixture.result().table.search.status).toBe("ready"));
  await selectOption("Enabled", "No");
  await waitForCard(() => expect(fixture.result().table.search.enabled).toBe(false));
  await selectOption("Rank", "Zero");
  await waitForCard(() => expect(fixture.result().table.search.rank).toBe(0));
  await selectOption("Code", "Empty code");
  await waitForCard(() => expect(fixture.result().table.search.code).toBe(""));
  await selectOption("Code", "Literal all");
  await waitForCard(() => expect(fixture.result().table.search.code).toBe("all"));
  await selectOption("Code", "Code: All");
  await waitForCard(() => expect(fixture.result().table.search.code).toBeUndefined());
  expect(fixture.result().table.search).toMatchObject({ status: "ready", enabled: false, rank: 0 });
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
  expect(fixture.result().table.input).toMatchObject({ status: "ready", page: 1 });
  expect(fixture.container.textContent).toContain("First record");
  expect(fixture.history.length).toBe(2);
  await act(async () => pending.reject(new TenonCommunicationException("network")));
  await waitForCard(() => expect(fixture.result().query.isError).toBe(true));
  const failedHref = fixture.router.state.location.href;
  const headerFilter = fixture.container.querySelector(
    'th button[aria-label="Filter Status: Done"]',
  );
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
  const checked = [...document.querySelectorAll('[role="menuitemradio"][aria-checked="true"]')];
  expect(checked.map((item) => item.textContent)).toStrictEqual(["Done"]);
  const clear = [...document.querySelectorAll('[role="menuitemradio"]')].find(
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
  expect(fixture.result().table.search.status).toBe("ready");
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

it("keeps group-matched quick filters in the toolbar and renders only one leaf header filter", async () => {
  const fixture = await mountCard({
    memory: true,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.group({
        id: "rank",
        header: "Group rank",
        columns: COLUMN_HELPER.columns([
          COLUMN_HELPER.accessor("status", {
            header: "Status",
            meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
          }),
        ]),
      }),
      COLUMN_HELPER.accessor("title", { header: "Record title" }),
    ]),
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  expect(fixture.container.querySelectorAll('th button[aria-label="Filter Status"]')).toHaveLength(
    1,
  );
  expect(fixture.container.querySelector('th button[aria-label^="Filter Group rank"]')).toBeNull();
  expect(fixture.container.querySelector('th button[aria-label="Filter Enabled"]')).toBeNull();
  await selectOption("Group rank", "Zero");
  await waitForCard(() => expect(fixture.result().table.search.rank).toBe(0));
  await selectColumnOption("Status", "Done");
  await waitForCard(() => expect(fixture.result().table.search.status).toBe("ready"));
});

it("preserves false, zero, empty-string and literal-all values in header radio menus", async () => {
  const fixture = await mountCard({
    memory: true,
    columns: COLUMN_HELPER.columns([
      COLUMN_HELPER.accessor("enabled", { header: "Enabled" }),
      COLUMN_HELPER.accessor("rank", { header: "Rank" }),
      COLUMN_HELPER.accessor("code", { header: "Code" }),
    ]),
  });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  await selectColumnOption("Enabled", "No");
  await waitForCard(() => expect(fixture.result().table.search.enabled).toBe(false));
  await selectColumnOption("Rank", "Zero");
  await waitForCard(() => expect(fixture.result().table.search.rank).toBe(0));
  await selectColumnOption("Code", "Empty code");
  await waitForCard(() => expect(fixture.result().table.search.code).toBe(""));
  await selectColumnOption("Code", "Literal all");
  await waitForCard(() => expect(fixture.result().table.search.code).toBe("all"));
  await selectColumnOption("Code", "Code: All");
  await waitForCard(() => expect(fixture.result().table.search.code).toBeUndefined());
  expect(fixture.result().table.search).toStrictEqual({ enabled: false, rank: 0 });
});

it("opens the advanced form above the separate table card and moves focus into it", async () => {
  const fixture = await mountCard();
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const toggle = fixture.container.querySelector('button[aria-label="Advanced filters"]');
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
  const toggle = fixture.container.querySelector('button[aria-label^="Advanced filters"]');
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

it.each([false, { search: false, quickFilters: false, advancedFilter: false }] as const)(
  "hides configured controls while retaining the committed filters",
  async (toolbar) => {
    const fixture = await mountCard({
      toolbar,
      search: {
        status: "ready",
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
      status: "ready",
      q: "First",
      filter: { combinator: "and" },
    });
  },
);

it("accepts custom empty content and toolbar content", async () => {
  const fixture = await mountCard({
    response: Promise.resolve({ ...PAGE, items: [] }),
    empty: <p>Custom empty</p>,
    toolbar: {
      extra: <button type="button">Local action</button>,
      search: { placeholder: "Find a record" },
    },
  });
  await waitForCard(() => expect(fixture.container.textContent).toContain("Custom empty"));
  expect(fixture.container.textContent).toContain("Local action");
  expect(
    fixture.container.querySelector<HTMLInputElement>('input[type="search"]')?.placeholder,
  ).toBe("Find a record");
  const extra = [...fixture.container.querySelectorAll("button")].find(
    (button) => button.textContent === "Local action",
  );
  const advanced = fixture.container.querySelector('button[aria-label="Advanced filters"]');
  const search = fixture.container.querySelector('button[aria-label="Show search"]');
  if (!extra || !search || !advanced) {
    throw new Error("Expected extra content, search and Advanced in toolbar order");
  }
  expect(extra.compareDocumentPosition(search)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(search.compareDocumentPosition(advanced)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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
    expect(trigger.getAttribute("aria-label")).toBe("Show search (active)");
    await act(async () => trigger.click());
    expect(input.value).toBe("Disclosure");
    expect(document.activeElement).toBe(input);
    expect(fixture.request).toHaveBeenCalledTimes(2);
  },
);

it("generates advanced fields/operators, keeps language changes in the editor and applies only valid drafts", async () => {
  const fixture = await mountCard({ memory: true });
  await waitForCard(() => expect(fixture.result().query.isSuccess).toBe(true));
  const toggle = fixture.container.querySelector('button[aria-label="Advanced filters"]');
  if (!(toggle instanceof HTMLButtonElement)) {
    throw new Error("Expected advanced toggle");
  }
  await act(async () => toggle.click());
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
  const cursor = defineListQuery({ ...DEFINITION, pagination: LIST_PAGINATION.CURSOR });
  // @ts-expect-error The card's controller/query contract accepts only offset definitions.
  type CursorProps = TenonTableProps<typeof cursor>;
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
  expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  parent?.append(trigger);
});
