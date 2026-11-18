import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { CellContext } from "@tanstack/react-table";
import { MotionConfig } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import type { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";
import { defineTableConfig } from "../../factories/table-config.factory.ts";
import { useTableSearch } from "../../hooks/use-table-search.ts";
import type { TableSearchController } from "../../hooks/use-table-search.ts";
import type { TableConfig } from "../../types/table-config.types.ts";
import type { TenonTableSettings } from "../../types/tenon-table.types.ts";
import { TableView } from "./table-view.tsx";

const CONFIG = createSearchConfig({
  item: z.object({ id: z.string(), name: z.string(), budget: z.number().nullable() }),
  fields: { name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true } },
  defaultSort: "name",
});
type Row = z.output<typeof CONFIG.item>;
type Page = z.output<typeof CONFIG.offsetOutput>;
type Input = z.output<typeof CONFIG.offsetInput>;
type CursorInput = z.output<typeof CONFIG.cursorInput>;
type CursorPage = z.output<typeof CONFIG.cursorOutput>;
type Controller = TableSearchController<TableConfig<typeof CONFIG, "offset">>;
type NativeTable = CellContext<typeof TENON_TABLE_FEATURES, Row>["table"];
const ENTRY: Row = { id: "a", name: "Entry", budget: 7 };
const OTHER: Row = { id: "b", name: "Other", budget: 9 };
const FORM_DEFAULTS: { name: string; budget: number | null } = { name: "Entry", budget: 7 };
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Row>();
const BASELINE: TenonTableSettings = { hidden: ["budget", "permission-excluded"] };
const STORAGE_KEY = "tenon.table:composition-account:composition";
const REVEALED_IDS = ["budget", "permission-excluded"];
const MODES = ["controlled", "stored"] as const;
let cache: ReturnType<typeof createQueryClient> | undefined;
let nativeTable: NativeTable | undefined;

// Capture the native engine through its existing cell context rather than a test-only prop.
function CaptureTable({ table }: { table: NativeTable }) {
  useEffect(() => {
    nativeTable = table;
  }, [table]);
  return null;
}

// Query responses own their counts even when the presentation retains an absent editor.
function listPage(items: Row[]): Page {
  return {
    items,
    pagination: {
      page: 1,
      pageSize: 20,
      total: items.length,
      pageCount: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  };
}

// The old matchMedia stub matched every query, including the desktop one.
beforeEach(async () => {
  await page.viewport(1280, 800);
  localStorage.clear();
});
afterEach(async () => {
  cache?.clear();
  cache = undefined;
  nativeTable = undefined;
  localStorage.clear();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  // A phone page change scrolls the window; reset it while this tree is still mounted.
  window.scrollTo(0, 0);
});

// One real controller, settings owner and native Form exercise the actual private composition.
async function mount(mode: "controlled" | "stored" = "controlled") {
  if (mode === "stored" && !localStorage.getItem(STORAGE_KEY)) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...BASELINE, version: 2, savedAt: Date.now() }),
    );
  }
  const request = vi
    .fn<(input: Input) => Promise<Page>>()
    .mockResolvedValue(listPage([ENTRY, OTHER]));
  const writes = vi.fn<(value: { name: string }) => void>();
  const changed = vi.fn<(value: TenonTableSettings | null) => void>();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  const binding = defineTableConfig(CONFIG, {
    queryOptions: (input) => {
      const normalized = CONFIG.offsetInput.parse(input);
      return {
        queryKey: ["composition", normalized],
        queryFn: () => request(normalized),
        placeholderData: keepPreviousData,
        staleTime: Infinity,
      };
    },
  });
  let current:
    | {
        table: Controller;
        setEditing: (value: boolean) => void;
        form: ReturnType<typeof useRowForm>;
      }
    | undefined;
  // The complete native model remains separate from caller-selected write fields.
  function useRowForm() {
    return useTenonForm({
      defaultValues: FORM_DEFAULTS,
      onSubmit: ({ value }) => writes({ name: value.name }),
    });
  }
  function View() {
    const table = useTableSearch(binding, { syncToUrl: false });
    const [editing, setEditing] = useState(true);
    const [saved, setSaved] = useState<TenonTableSettings | null>(BASELINE);
    const form = useRowForm();
    const { TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
    const columns = useMemo(
      () =>
        HELPER.columns([
          HELPER.accessor("name", {
            header: "Name",
            cell: ({ row, table }) => (
              <>
                <CaptureTable table={table} />
                {editing && row.id === ENTRY.id ? (
                  <TenonFormInput name="name" label="Row name" />
                ) : (
                  row.original.name
                )}
              </>
            ),
          }),
          HELPER.accessor("budget", {
            header: "Budget",
            meta: { defaultHidden: true },
            cell: ({ row }) =>
              editing && row.id === ENTRY.id ? (
                <TenonFormNumberInput name="budget" label="Row budget" />
              ) : (
                row.original.budget
              ),
          }),
        ]),
      [editing, TenonFormInput, TenonFormNumberInput],
    );
    const items = table.query.data?.items ?? [];
    const renderedItems =
      editing && !items.some((row) => row.id === ENTRY.id) ? [ENTRY, ...items] : items;
    useEffect(() => {
      current = { table, setEditing, form };
    }, [table, form]);
    return (
      <TableView
        table={table}
        columns={columns}
        label="Composition"
        height="auto"
        settings={
          mode === "controlled"
            ? {
                value: saved,
                onChange: (next) => {
                  changed(next);
                  setSaved(next);
                },
              }
            : { persistenceKey: "composition", onChange: changed }
        }
        renderedItems={renderedItems}
        temporarilyVisibleColumnIds={editing ? REVEALED_IDS : undefined}
        columnPreferenceChangesDisabled={editing}
        renderDataRegion={(region) => (
          <TenonForm key="session" form={form} layout="vertical">
            {region}
            <button type="submit">Save row</button>
          </TenonForm>
        )}
      />
    );
  }
  const router = createRouter({
    routeTree: createRootRoute({
      beforeLoad: () => ({ me: { id: "composition-account" } }),
      component: View,
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  await render(
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={queryClient}>
        <MotionConfig reducedMotion="always">
          <RouterProvider router={router} />
        </MotionConfig>
      </QueryClientProvider>
    </I18nextProvider>,
  );
  // The assertions use the committed controller rather than a copied query result.
  function result() {
    if (!current || !nativeTable) {
      throw new Error("Expected mounted composition");
    }
    return { ...current, native: nativeTable };
  }
  await expect.poll(() => current !== undefined && nativeTable !== undefined).toBe(true);
  await expect.poll(() => result().table.query.isSuccess).toBe(true);
  return { result, request, writes, changed, queryClient };
}

const rowName = page.getByRole("textbox", { name: "Row name" });
const rowBudget = page.getByRole("textbox", { name: "Row budget" });
const gear = page.getByRole("button", { name: "Table settings", exact: true });
// Form-associated nodes have no role of their own, so only a selector reaches the filter Form.
function filterForm() {
  return document.querySelector<HTMLFormElement>('form[id$="-form"]');
}
// The text of a control's described feedback, such as its error message.
function feedback(control: Element) {
  const ids = control.getAttribute("aria-describedby")?.split(" ") ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
}
// The progress bar's delayed reveal is a CSS animation whose delay reads `--loading-delay`.
function progressRevealDelay() {
  const reveal = document.querySelector('[data-slot="table-progress"] > span');
  return reveal
    ?.getAnimations()
    .find(
      (animation) =>
        animation instanceof CSSAnimation && animation.animationName === "loading-reveal",
    )
    ?.effect?.getTiming().delay;
}
// A NumberInput takes a whole replacement as select-all plus keystrokes (pilot item 5).
async function replaceNumber(value: string) {
  await userEvent.tripleClick(rowBudget);
  await userEvent.keyboard(value);
}

it("composes only the real data region inside the row Form, keeping keyword/filter/pagination siblings", async () => {
  const fixture = await mount();
  await userEvent.click(page.getByRole("button", { name: "Show search" }));
  const keyword = page.getByRole("searchbox");
  await expect.element(keyword).toBeVisible();
  const keywordInput = keyword.element();
  expect(keywordInput).toBeInstanceOf(HTMLInputElement);
  expect(keywordInput instanceof HTMLInputElement && keywordInput.form).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Filters" }));
  await expect.poll(filterForm).not.toBeNull();
  expect(document.querySelectorAll("form")).toHaveLength(2);
  expect(document.querySelector("form form")).toBeNull();
  const nameInput = rowName.element();
  const rowForm = nameInput instanceof HTMLInputElement ? nameInput.form : null;
  expect(rowForm?.contains(document.querySelector("table"))).toBe(true);
  const filter = filterForm();
  if (!filter) {
    throw new Error("Expected actual filter Form");
  }
  expect(rowForm?.contains(filter)).toBe(false);
  const before = fixture.request.mock.calls.length;
  const submitted = vi.fn<(event: SubmitEvent) => void>();
  filter.addEventListener("submit", submitted);
  // The filter's own submit button, outside the row Form, submits the unchanged filter.
  await userEvent.click(page.getByRole("button", { name: "Search", exact: true }));
  await expect.poll(() => submitted).toHaveBeenCalledOnce();
  expect(fixture.writes).not.toHaveBeenCalled();
  expect(fixture.request.mock.calls.length).toBe(before);
});

it("retains native field nodes, shown errors and local drafts through reads, absence, pending/error/empty and reappearance without false counts", async () => {
  const fixture = await mount();
  const name = rowName.element();
  const budget = rowBudget.element();
  await userEvent.fill(rowName, "Retained name");
  await replaceNumber("-");
  // Enter submits from the field itself: pressing Save would blur it and settle the draft first.
  await userEvent.keyboard("{Enter}");
  await expect.element(rowBudget).toHaveAttribute("aria-invalid", "true");
  const error = feedback(budget);
  expect(error).not.toBe("");
  const pending = Promise.withResolvers<Page>();
  fixture.request.mockReturnValueOnce(pending.promise);
  void fixture.result().table.setSearch({ q: "pending" });
  await expect.poll(() => fixture.result().table.query.isFetching).toBe(true);
  expect(rowBudget.element()).toBe(budget);
  await expect.poll(() => document.querySelector('[data-slot="table-progress"]')).not.toBeNull();
  expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  expect(progressRevealDelay()).toBe(300);
  pending.reject(new Error("New address failed"));
  await expect.poll(() => fixture.result().table.query.isError).toBe(true);
  await expect.poll(() => document.querySelector('[data-slot="table-progress"]')).toBeNull();
  expect(fixture.result().table.query.data).toBeUndefined();
  expect(rowBudget.element()).toBe(budget);
  // The read failure's alert, with its retry, beside the budget field's own error alert.
  await expect
    .element(
      page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Try again" }) }),
    )
    .toBeVisible();
  expect(fixture.result().native.options.rowCount).toBeUndefined();
  fixture.request.mockResolvedValueOnce(listPage([]));
  void fixture.result().table.setSearch({ q: "empty" });
  await expect.poll(() => fixture.result().table.query.data?.items).toHaveLength(0);
  await expect.poll(() => fixture.result().native.getRowCount()).toBe(0);
  expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(rowBudget.element()).toBe(budget);
  expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  fixture.request.mockResolvedValueOnce(listPage([OTHER]));
  void fixture.result().table.setSearch({ q: "absent" });
  await expect.poll(() => fixture.result().table.query.data?.items).toStrictEqual([OTHER]);
  await expect.poll(() => fixture.result().native.getRowCount()).toBe(1);
  expect(document.querySelectorAll("tbody tr")).toHaveLength(2);
  fixture.request.mockResolvedValueOnce(
    listPage([OTHER, { ...ENTRY, name: "Server replacement", budget: 100 }]),
  );
  void fixture.result().table.setSearch({ q: "returned" });
  await expect
    .poll(() => fixture.result().table.query.data?.items[1]?.name)
    .toBe("Server replacement");
  expect(document.querySelectorAll('input[name="name"]')).toHaveLength(1);
  expect(rowName.element()).toBe(name);
  expect(rowBudget.element()).toBe(budget);
  await expect.element(rowName).toHaveValue("Retained name");
  await expect.element(rowBudget).toHaveValue("-");
  await expect.element(rowBudget).toHaveAttribute("aria-invalid", "true");
  expect(feedback(budget)).toBe(error);
  expect(fixture.result().form.store.get().values).toStrictEqual({
    name: "Retained name",
    budget: 7,
  });
  await userEvent.fill(rowName, "Entry");
  await replaceNumber("7");
  await expect.poll(() => fixture.result().form.store.get().values).toStrictEqual(FORM_DEFAULTS);
  expect(fixture.writes).not.toHaveBeenCalled();
  expect(
    fixture.queryClient.getQueryData(["composition", CONFIG.offsetInput.parse({ q: "empty" })]),
  ).toStrictEqual(listPage([]));
});

it("keeps actual quick-filter portal Enter and Apply out of native row submission", async () => {
  const fixture = await mount();
  const trigger = page.getByRole("button", { name: /^Filter Name/ });
  await expect.element(trigger).toHaveAttribute("type", "button");
  const nameInput = rowName.element();
  if (!(nameInput instanceof HTMLInputElement) || !nameInput.form) {
    throw new Error("Expected the row Form");
  }
  const rowSubmits = vi.fn<(event: SubmitEvent) => void>();
  nameInput.form.addEventListener("submit", rowSubmits);
  await userEvent.click(trigger);
  const popup = page.getByRole("dialog");
  const control = popup.getByRole("textbox");
  await expect.element(control).toBeVisible();
  const controlInput = control.element();
  expect(controlInput instanceof HTMLInputElement && controlInput.form).toBeNull();
  expect(controlInput.closest("form")).toBeNull();
  await userEvent.fill(control, "header query");
  await userEvent.keyboard("{Enter}");
  const apply = popup.getByRole("button", { name: "Apply" });
  await expect.element(apply).toHaveAttribute("type", "button");
  await userEvent.click(apply);
  await expect.poll(() => fixture.result().table.filterValues.name).toBe("header query");
  expect(rowSubmits).not.toHaveBeenCalled();
  expect(fixture.writes).not.toHaveBeenCalled();
});

it.each(MODES)(
  "shares the original settings owner while temporarily revealing only configured columns (%s)",
  async (mode) => {
    expect(MODES).toHaveLength(2);
    const fixture = await mount(mode);
    const before = localStorage.getItem(STORAGE_KEY);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const header = () => document.querySelector("thead");
    expect(header()).toMatchTextContent(/Budget/);
    expect(header()).not.toMatchTextContent(/permission-excluded/);
    await expect.element(gear).toBeDisabled();
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    fixture.result().setEditing(false);
    await expect.element(gear).toBeEnabled();
    expect(header()).not.toMatchTextContent(/Budget/);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  },
);

// The pagination cases fake only the transport; each read answers with the page its test builds.
const offsetRead = vi.fn<(input: Input) => Promise<Page>>();
const cursorRead = vi.fn<(input: CursorInput) => Promise<CursorPage>>();
const OFFSET_BINDING = defineTableConfig(CONFIG, {
  queryOptions: (input) => {
    const normalized = CONFIG.offsetInput.parse(input);
    return {
      queryKey: ["paged", normalized],
      queryFn: () => offsetRead(normalized),
      staleTime: Infinity,
    };
  },
});
const CURSOR_BINDING = defineTableConfig(CONFIG, {
  pagination: "cursor",
  queryOptions: (input) => {
    const normalized = CONFIG.cursorInput.parse(input);
    return {
      queryKey: ["paged-cursor", normalized],
      queryFn: () => cursorRead(normalized),
      staleTime: Infinity,
    };
  },
});
const NAME_COLUMNS = HELPER.columns([HELPER.accessor("name", { header: "Name" })]);
const rowsPerPage = page.getByRole("combobox", { name: "Rows per page", exact: true });
const entryCell = page.getByRole("cell", { name: "Entry", exact: true });

function OffsetList() {
  const table = useTableSearch(OFFSET_BINDING);
  return <TableView table={table} columns={NAME_COLUMNS} label="Paged" height="auto" />;
}
function CursorList() {
  const table = useTableSearch(CURSOR_BINDING);
  return <TableView table={table} columns={NAME_COLUMNS} label="Paged" height="auto" />;
}

// A URL-synced list starts at the search its address names.
async function mountList(List: () => ReactNode, href: string) {
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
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
function offsetPage(input: Input, total: number): Page {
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

// A cursor page with no earlier page; a page after an anchor is empty.
function cursorPage(input: CursorInput, hasNextPage: boolean): CursorPage {
  return {
    items: input.after ? [] : [ENTRY, OTHER],
    pagination: {
      pageSize: input.pageSize,
      hasNextPage,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: hasNextPage ? "next" : null,
    },
  };
}

// The rectangle the Button's coarse `::after` covers, inside its 1px border.
function touchTarget(element: Element) {
  const box = element.getBoundingClientRect();
  const after = getComputedStyle(element, "::after");
  const border = Number.parseFloat(getComputedStyle(element).borderTopWidth);
  return {
    left: box.left + border + Number.parseFloat(after.left),
    right: box.right - border - Number.parseFloat(after.right),
    top: box.top + border + Number.parseFloat(after.top),
    bottom: box.bottom - border - Number.parseFloat(after.bottom),
  };
}

it.each([
  { list: "fits one page at the default size", href: "/", total: 20, shown: false },
  { list: "has a second page", href: "/", total: 21, shown: true },
  { list: "names its page size", href: "/?pageSize=50", total: 2, shown: true },
])("offset pagination when the list $list: shown $shown", async ({ href, total, shown }) => {
  offsetRead.mockImplementation(async (input) => offsetPage(input, total));
  await mountList(OffsetList, href);
  await expect.element(entryCell).toBeVisible();
  // The rows and the bar render from the same response.
  expect(rowsPerPage.query() !== null).toBe(shown);
});

it.each([
  { list: "has no neighbouring page or position", href: "/", hasNextPage: false, shown: false },
  { list: "has a next page", href: "/", hasNextPage: true, shown: true },
  { list: "names its page size", href: "/?pageSize=50", hasNextPage: false, shown: true },
])("cursor pagination when the list $list: shown $shown", async ({ href, hasNextPage, shown }) => {
  cursorRead.mockImplementation(async (input) => cursorPage(input, hasNextPage));
  await mountList(CursorList, href);
  await expect.element(entryCell).toBeVisible();
  expect(rowsPerPage.query() !== null).toBe(shown);
});

it("keeps cursor pagination and its First page on an empty page at a position", async () => {
  cursorRead.mockImplementation(async (input) => cursorPage(input, false));
  await mountList(CursorList, "/?after=anchor");
  await expect.element(rowsPerPage).toBeVisible();
  await expect.element(page.getByRole("button", { name: "First page", exact: true })).toBeEnabled();
  expect(entryCell.query()).toBeNull();
});

it("draws 32px page buttons whose 44px coarse targets do not overlap", async () => {
  // Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  offsetRead.mockImplementation(async (input) => offsetPage(input, 60));
  await mountList(OffsetList, "/?page=2");
  const buttons = page
    .getByRole("navigation", { name: "Page 2 of 3", exact: true })
    .getByRole("button");
  await expect.poll(() => buttons.elements()).toHaveLength(4);
  const targets = buttons.elements().map((button) => {
    expect(button.getBoundingClientRect().width).toBe(32);
    expect(button.getBoundingClientRect().height).toBe(32);
    return touchTarget(button);
  });
  for (const box of targets) {
    expect(box.right - box.left).toBeGreaterThanOrEqual(44);
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(44);
  }
  // In one row, no target overlaps its neighbour exactly when every edge follows the one before.
  const edges = targets.flatMap((box) => [box.left, box.right]);
  expect(edges).toStrictEqual(edges.toSorted((a, b) => a - b));
});

const previousPage = page.getByRole("button", { name: "Previous page", exact: true });
const nextPage = page.getByRole("button", { name: "Next page", exact: true });

it("pages a phone list with Previous, the page and Next at 44px, keeping the page size from the address", async () => {
  await page.viewport(390, 800);
  offsetRead.mockImplementation(async (input) => offsetPage(input, 120));
  await mountList(OffsetList, "/?page=2&pageSize=50");
  const pager = page.getByRole("navigation", { name: "Page 2 of 3", exact: true });
  await expect.element(pager).toBeVisible();
  expect(pager.element().textContent).toBe("2 / 3");
  const buttons = pager.getByRole("button").elements();
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toStrictEqual([
    "Previous page",
    "Next page",
  ]);
  for (const button of buttons) {
    const box = button.getBoundingClientRect();
    expect([box.width, box.height]).toStrictEqual([44, 44]);
  }
  await expect.element(page.getByText("Total: 120", { exact: true })).toBeVisible();
  expect(rowsPerPage.query()).toBeNull();
  await userEvent.click(nextPage);
  await expect.poll(() => offsetRead.mock.lastCall?.[0]).toMatchObject({ page: 3, pageSize: 50 });
});

it("pages a phone cursor list with Previous and Next, returning from an empty page to the first", async () => {
  await page.viewport(390, 800);
  cursorRead.mockImplementation(async (input) => cursorPage(input, true));
  await mountList(CursorList, "/");
  await expect.element(nextPage).toBeEnabled();
  await expect.element(previousPage).toBeDisabled();
  expect(page.getByRole("button", { name: "First page", exact: true }).query()).toBeNull();
  expect(rowsPerPage.query()).toBeNull();
  await userEvent.click(nextPage);
  await expect.poll(() => cursorRead.mock.lastCall?.[0].after).toBe("next");
  // The empty page after the anchor has no start cursor, so Previous returns to the first page.
  await expect.element(page.getByText("Entry", { exact: true })).not.toBeInTheDocument();
  await expect.element(previousPage).toBeEnabled();
  await userEvent.click(previousPage);
  await expect.element(page.getByText("Entry", { exact: true })).toBeVisible();
  await expect.element(previousPage).toBeDisabled();
});

it("brings a phone list's top into view when its page changes", async () => {
  await page.viewport(390, 800);
  offsetRead.mockImplementation(async (input) => offsetPage(input, 60));
  function SpacedList() {
    return (
      <>
        <div style={{ height: 1000 }} />
        <OffsetList />
        <div style={{ height: 1000 }} />
      </>
    );
  }
  await mountList(SpacedList, "/");
  await userEvent.click(nextPage);
  await expect
    .poll(() =>
      Math.round(page.getByRole("region", { name: "Paged" }).element().getBoundingClientRect().top),
    )
    .toBe(0);
});

it.each([
  { layout: undefined, width: 390, cards: true },
  { layout: undefined, width: 1440, cards: false },
  { layout: "table", width: 390, cards: false },
  { layout: "cards", width: 1440, cards: true },
] as const)("layout $layout at $width px shows cards: $cards", async ({ layout, width, cards }) => {
  await page.viewport(width, 800);
  offsetRead.mockImplementation(async (input) => offsetPage(input, 2));
  function LayoutList() {
    const table = useTableSearch(OFFSET_BINDING);
    return (
      <TableView table={table} columns={NAME_COLUMNS} label="Paged" height="auto" layout={layout} />
    );
  }
  await mountList(LayoutList, "/");
  await expect.element(page.getByText("Entry", { exact: true })).toBeVisible();
  expect(page.getByRole("table").query() === null).toBe(cards);
  expect(page.getByRole("article", { name: "Entry", exact: true }).query() === null).toBe(!cards);
  // Cards sit on the page: the table card section drops its frame.
  expect(page.getByRole("region", { name: "Paged" }).element().getAttribute("data-layout")).toBe(
    cards ? "cards" : null,
  );
});
