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
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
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
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true },
    priority: { valueType: VALUE_TYPES.NUMBER, filter: true },
    status: { valueType: VALUE_TYPES.ENUM, filter: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, filter: true },
    rank: { valueType: VALUE_TYPES.NUMBER, filter: true, sort: true },
    code: { valueType: VALUE_TYPES.ENUM, filter: true },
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
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
beforeAll(async () => {
  await import("#/components/tenon/tenon-table/components/advanced-filter/components/condition-builder/condition-builder.tsx");
});
beforeEach(async () => {
  await page.viewport(1280, 900);
});
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  vi.unstubAllGlobals();
});
// The mounted consumer uses the public card, real controller and options factory together.
async function renderCard({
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
  screen = await render(content);
  await committed.promise;
  // Assertions require a committed consumer instead of silently reading an absent mount.
  function result() {
    if (!current) {
      throw new Error("Expected mounted card");
    }
    return current;
  }
  return { request, queryClient, options, result };
}

const OPERATIONS = ["Enable", "Restore"];
it.each(OPERATIONS)(
  "returns focus to the usable row trigger after an unconfirmed immediate %s failure",
  async (operation) => {
    expect(OPERATIONS).toHaveLength(2);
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
    const fixture = await renderCard({
      columns,
      withToasts: true,
      response: Promise.resolve({
        ...PAGE,
        items: [first, { ...first, id: "two", title: "Second record" }],
        pagination: { ...PAGE.pagination, total: 2 },
      }),
    });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    const trigger = page
      .getByRole("button", { name: "Actions for First record", exact: true })
      .element();
    const second = page
      .getByRole("button", { name: "Actions for Second record", exact: true })
      .element();
    if (!trigger || !second) {
      throw new Error("Expected actual row menu triggers");
    }
    await userEvent.click(trigger);
    await userEvent.click(page.getByRole("menuitem", { name: operation, exact: true }));
    await expect.element(trigger).toBeDisabled();
    expect(trigger.getAttribute("aria-busy")).toBe("true");
    await expect.element(second).toBeEnabled();
    expect(second.getAttribute("aria-busy")).toBe("false");
    expect(write).toHaveBeenCalledOnce();
    pending.reject(new TenonCommunicationException("network"));
    await running;
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expect.poll(() => document.activeElement).toBe(trigger);
    await expect.element(trigger).toBeEnabled();
    expect(trigger.getAttribute("aria-busy")).toBe("false");
    expect(feedback).toHaveBeenCalledOnce();
    expect(feedback).toHaveBeenCalledWith(expect.objectContaining({ type: "error", timeout: 0 }));
    await expect
      .element(
        page.getByText("We could not confirm the result.", {
          exact: true,
        }),
      )
      .toHaveTextContent("We could not confirm the result.");
    await userEvent.click(trigger);
    await expect.element(page.getByRole("menu")).toBeVisible();
    expect(write).toHaveBeenCalledOnce();
  },
);

const MODES = ["immediate", "confirmation"] as const;
it.each(MODES)(
  "keeps focus on the actual table when a %s write removes the action row",
  async (mode) => {
    expect(MODES).toHaveLength(2);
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
    const fixture = await renderCard({ columns, response: Promise.resolve(initial) });
    await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
    const trigger = page
      .getByRole("button", { name: "Actions for First record", exact: true })
      .element();
    await userEvent.click(trigger);
    await userEvent.click(page.getByRole("menuitem", { name: "Remove", exact: true }));
    if (mode === "confirmation") {
      await userEvent.click(
        page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }),
      );
    }
    await running;
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    // Both popups' final focus runs at unmount; the table must hold focus after it.
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Actions for First record", exact: true }))
      .not.toBeInTheDocument();
    const table = page.getByRole("group", { name: "Records", exact: true }).element();
    expect(table).not.toBeNull();
    expect(table?.getAttribute("role")).toBe("group");
    expect(table?.getAttribute("aria-label")).toBe("Records");
    expect(page.elementLocator(table).getByRole("table").elements()).toHaveLength(1);
    expect(
      page.getByRole("region", { name: "Records", exact: true }).element().contains(table),
    ).toBe(true);
    // Operation completion precedes the primitive's final focus lifecycle; wait for its actual result.
    await expect.poll(() => document.activeElement).toBe(table);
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
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  const fixture = await renderCard({ columns });
  const returnFocus = vi.spyOn(fixture.result().actions, "returnFocus");
  await expect.poll(() => fixture.result().query.isSuccess).toBe(true);
  const trigger = page
    .getByRole("button", { name: "Actions for First record", exact: true })
    .element();
  if (!trigger) {
    throw new Error("Expected row trigger");
  }
  await userEvent.click(trigger);
  await expect.element(page.getByRole("menu")).toBeVisible();
  const popup = page.getByRole("menu").element();
  if (!popup) {
    throw new Error("Expected real menu popup");
  }
  await expect.poll(() => getComputedStyle(popup).opacity).toBe("1");
  const animations: Animation[] = [];
  const observer = new MutationObserver(() => {
    if (popup.hasAttribute("data-ending-style")) {
      popup.getAnimations().forEach((animation) => {
        if (!animations.includes(animation)) {
          animation.pause();
          animations.push(animation);
        }
      });
    }
  });
  observer.observe(popup, { attributes: true });
  await userEvent.click(page.getByRole("menuitem", { name: "Save", exact: true }));
  await running;
  await expect.poll(() => animations.length).toBeGreaterThan(0);
  expect(popup.isConnected).toBe(true);
  const parent = trigger.parentElement;
  trigger.remove();
  const returnsBeforeExit = returnFocus.mock.calls.length;
  observer.disconnect();
  animations.forEach((animation) => animation.finish());
  await expect.poll(() => popup.isConnected).toBe(false);
  await expect.poll(() => returnFocus.mock.calls.length).toBeGreaterThan(returnsBeforeExit);
  await expect.element(page.getByRole("group", { name: "Records", exact: true })).toHaveFocus();
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Records");
  expect(document.activeElement?.getAttribute("role")).toBe("group");
  expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  parent?.append(trigger);
});
