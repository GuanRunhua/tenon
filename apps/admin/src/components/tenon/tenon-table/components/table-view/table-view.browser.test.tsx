import { keepPreviousData, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { CellContext } from "@tanstack/react-table";
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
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
afterEach(() => {
  cache?.clear();
  cache = undefined;
  nativeTable = undefined;
  localStorage.clear();
});

// One real controller, settings owner and native Form exercise the actual private composition.
async function mount(mode: "controlled" | "stored" = "controlled") {
  if (mode === "stored" && !localStorage.getItem(STORAGE_KEY)) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...BASELINE, version: 1, savedAt: Date.now() }),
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
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="always">
            <RouterProvider router={router} />
          </MotionConfig>
        </LazyMotion>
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
const settingsButton = page.getByRole("button", { name: "Settings", exact: true });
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
    await expect.element(settingsButton).toBeDisabled();
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    fixture.result().setEditing(false);
    await expect.element(settingsButton).toBeEnabled();
    expect(header()).not.toMatchTextContent(/Budget/);
    expect(fixture.changed).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  },
);
