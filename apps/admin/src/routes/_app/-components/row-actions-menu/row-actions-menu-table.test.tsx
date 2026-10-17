// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { keepPreviousData, onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { QueryFunction, QueryFunctionContext, UseQueryOptions } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import type { TableConfig } from "#/components/tenon/tenon-table/types/table-config.types.ts";
import { Toaster, toast } from "#/components/ui/toast.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { RowActionsMenu } from "./row-actions-menu.tsx";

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
type Controller = TableSearchController<TableConfig<typeof DEFINITION, "offset">>;
type Key = readonly ["card-records", Input];
type Query = Controller["query"];
const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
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
  await import("#/components/tenon/tenon-table/components/advanced-filter/components/condition-builder/condition-builder.tsx");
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
  response,
  columns,
  withToasts = false,
}: {
  response?: Promise<Page>;
  columns: TenonTableProps<typeof DEFINITION>["columns"];
  withToasts?: boolean;
}) {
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
  const binding = defineTableConfig(DEFINITION, { queryOptions: options });
  let current:
    | { table: Controller; query: Query; actions: ReturnType<typeof useTableActions> }
    | undefined;
  const committed = Promise.withResolvers<void>();
  // Capture the committed real consumer without threading fixture state into production props.
  function PageView() {
    const table = useTableSearch(binding);
    const { query } = table;
    const actions = useTableActions({ query });
    useEffect(() => {
      current = { table, query, actions };
      committed.resolve();
    }, [table, query, actions]);
    return (
      <TenonTable
        table={table}
        columns={columns}
        actions={actions}
        label="Records"
        filterLabels={FILTER_LABELS}
      />
    );
  }
  const rootRoute = createRootRoute();
  const listRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "records",
    validateSearch: binding.searchSchema,
    component: PageView,
  });
  const history = createMemoryHistory({
    initialEntries: ["/records#details"],
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([listRoute]),
    history,
    scrollRestoration: false,
  });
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
  await act(async () => root?.render(content));
  await committed.promise;
  // Assertions require a committed consumer instead of silently reading an absent mount.
  function result() {
    if (!current) {
      throw new Error("Expected mounted card");
    }
    return current;
  }
  return { request, queryClient, options, result, container };
}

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
